-- ============================================================
-- MIGRATION 011: DROP-IN MONETIZATION + LOGICAL CANCELLATION
-- ============================================================
-- Purpose:
--   1. Drop-in (clase suelta) monetization: a student WITHOUT an active plan
--      can book a single class from the grid. The reservation starts as
--      payment_status='pending' (pay in person) and becomes 'paid' when the
--      admin records the collection. classes.base_price is the drop-in price.
--   2. Logical cancellation: unenrollment keeps the row (cancelled) with
--      cancelled_at/cancelled_by, so teachers can list who enrolled and who
--      dropped. Physical DELETE remains admin-only via RLS.
-- Safety: idempotent; additive columns; unique constraint replaced by a
--   partial unique index (mirrors studio_invitations pattern).
-- ============================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. ENROLLMENTS: payment state + cancellation audit
-- ----------------------------------------------------------------
ALTER TABLE public.enrollments
    ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20)
        CHECK (payment_status IN ('pending', 'paid'))
        DEFAULT NULL; -- NULL = plan-based reservation (quota covers it)

ALTER TABLE public.enrollments
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

ALTER TABLE public.enrollments
    ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.enrollments.payment_status IS
    'NULL: plan-based reservation. pending: drop-in reserved, awaiting in-person payment. paid: drop-in collected by admin.';

-- ----------------------------------------------------------------
-- 2. PAYMENTS: link to the drop-in reservation; nullable expiration
-- ----------------------------------------------------------------
ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS enrollment_id UUID
        REFERENCES public.enrollments(id) ON DELETE SET NULL;

ALTER TABLE public.payments
    ALTER COLUMN expiration_date DROP NOT NULL;

-- ----------------------------------------------------------------
-- 3. UNIQUE: allow re-booking after a logical cancellation.
--    The old table constraint (student_id, class_id, reservation_date)
--    blocked re-booking a cancelled slot forever. A partial unique index
--    keeps one ACTIVE row per (student, class, date) and ignores cancelled
--    ones (same pattern as idx_studio_invitations_unique_unconsumed).
-- ----------------------------------------------------------------
ALTER TABLE public.enrollments
    DROP CONSTRAINT IF EXISTS enrollments_student_class_date_unique;
-- The inline-declared UNIQUE gets an auto-generated name; drop it too.
ALTER TABLE public.enrollments
    DROP CONSTRAINT IF EXISTS enrollments_student_id_class_id_reservation_date_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_enrollments_active_unique
    ON public.enrollments (student_id, class_id, reservation_date)
    WHERE attendance_status <> 'cancelled';

-- Migration 011: self-cancellation is logical (self_cancel_enrollment RPC);
-- the physical-DELETE self policy is dropped so students can never destroy
-- the attendance/cancellation history (or the payment link) directly.
DROP POLICY IF EXISTS enrollments_self_delete ON public.enrollments;

-- ----------------------------------------------------------------
-- 4. HELPER: active-capacity guard (server-side, replaces the app-level
--    check for drop-in booking)
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.class_has_capacity(
    p_class_id UUID,
    p_reservation_date DATE
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT c.capacity FROM public.classes c WHERE c.id = p_class_id), 0
    ) > (
        SELECT COUNT(*)
        FROM   public.enrollments e
        WHERE  e.class_id         = p_class_id
          AND  e.reservation_date = p_reservation_date
          AND  e.attendance_status <> 'cancelled'
    );
$$;

-- ----------------------------------------------------------------
-- 5. STUDENT: self book a drop-in class (no plan required)
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.self_enroll_dropin(p_class_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_studio_id UUID;
    v_base_price NUMERIC(10,2);
    v_enrollment_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Class exists; its studio is the source of truth; drop-in must be priced
    SELECT c.studio_id, c.base_price INTO v_studio_id, v_base_price
      FROM public.classes c
     WHERE c.id = p_class_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La clase no existe';
    END IF;

    IF v_base_price IS NULL OR v_base_price <= 0 THEN
        RAISE EXCEPTION 'Esta clase no se vende por separado: requiere plan';
    END IF;

    -- Guard: caller holds a student membership in the class's studio
    IF NOT EXISTS (
        SELECT 1 FROM public.studio_members sm
        WHERE sm.studio_id = v_studio_id
          AND sm.user_id   = auth.uid()
          AND sm.role      = 'student'
    ) THEN
        RAISE EXCEPTION 'Solo un alumno del estudio puede inscribirse en esta clase';
    END IF;

    -- Serialize bookings for this class: the advisory lock makes
    -- the capacity check race-free (TOCTOU guard).
    PERFORM pg_advisory_xact_lock(hashtextextended('class:' || p_class_id::text, 0));

    -- Guard: capacity, server-side (cancelled rows do not occupy a spot)
    IF NOT public.class_has_capacity(p_class_id, CURRENT_DATE) THEN
        RAISE EXCEPTION 'La clase ha alcanzado su capacidad máxima para esa fecha.';
    END IF;

    -- The partial unique index permits re-booking after a cancellation: the
    -- cancelled row stays as history and a NEW active row is created. The
    -- cancelled row is never repurposed, so the cancellation audit survives.
    BEGIN
        INSERT INTO public.enrollments (
            studio_id, student_id, class_id, reservation_date,
            attendance_status, plan_id, payment_status
        ) VALUES (
            v_studio_id, auth.uid(), p_class_id, CURRENT_DATE,
            'pending', NULL, 'pending'
        )
        RETURNING id INTO v_enrollment_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Ya estás inscripto en esta clase para ese día.';
    END;

    RETURN v_enrollment_id;
END;
$$;

-- ----------------------------------------------------------------
-- 6. STUDENT: logical self-cancellation (keeps the row for the teacher)
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.self_cancel_enrollment(p_enrollment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Strictly future: a same-day reservation can only be managed by the admin
-- (it may already have been attended or must be recorded as a debt).
UPDATE public.enrollments
       SET attendance_status = 'cancelled',
           cancelled_at      = now(),
           cancelled_by      = auth.uid()
     WHERE id              = p_enrollment_id
       AND student_id      = auth.uid()
       AND attendance_status = 'pending'
       AND reservation_date > CURRENT_DATE
       AND payment_status IS DISTINCT FROM 'paid';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se canceló ninguna inscripción (no existe o no es tuya)';
    END IF;
END;
$$;

-- ----------------------------------------------------------------
-- 7. ADMIN: sell a drop-in class (create/complete reservation + payment in
--    one transaction). Price defaults to the class drop-in price.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sell_dropin(
    p_student_id      UUID,
    p_class_id        UUID,
    p_reservation_date DATE,
    p_amount          NUMERIC(10,2) DEFAULT NULL,
    p_method          VARCHAR(20) DEFAULT 'efectivo'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_studio_id UUID;
    v_base_price NUMERIC(10,2);
    v_activity_name VARCHAR;
    v_amount NUMERIC(10,2);
    v_enrollment_id UUID;
    v_payment_id UUID;
    v_caller_is_admin BOOLEAN;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    SELECT c.studio_id, c.base_price, c.activity_name
      INTO v_studio_id, v_base_price, v_activity_name
      FROM public.classes c
     WHERE c.id = p_class_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La clase no existe';
    END IF;

    -- Guard: caller is an admin of the class's studio
    SELECT EXISTS (
        SELECT 1 FROM public.studio_members sm
        WHERE sm.studio_id = v_studio_id
          AND sm.user_id   = auth.uid()
          AND sm.role      = 'admin'
    ) INTO v_caller_is_admin;

    IF NOT v_caller_is_admin THEN
        RAISE EXCEPTION 'Access denied: only a studio admin can sell drop-in classes';
    END IF;

    -- Guard: the buyer holds a membership (student) in that studio
    IF NOT EXISTS (
        SELECT 1 FROM public.studio_members sm
        WHERE sm.studio_id = v_studio_id
          AND sm.user_id   = p_student_id
          AND sm.role      = 'student'
    ) THEN
        RAISE EXCEPTION 'El alumno no pertenece a este estudio';
    END IF;

    IF p_reservation_date IS NULL THEN
        RAISE EXCEPTION 'Se requiere la fecha de la clase';
    END IF;

    -- Serialize bookings for this class: the advisory lock makes
    -- the capacity check race-free (TOCTOU guard).
    PERFORM pg_advisory_xact_lock(hashtextextended('class:' || p_class_id::text, 0));

    -- Guard: capacity, server-side
    IF NOT public.class_has_capacity(p_class_id, p_reservation_date) THEN
        RAISE EXCEPTION 'La clase ha alcanzado su capacidad máxima para esa fecha.';
    END IF;

    v_amount := COALESCE(p_amount, v_base_price);
    IF v_amount IS NULL OR v_amount < 0 OR v_amount = 'NaN'::numeric THEN -- NaN guard
        RAISE EXCEPTION 'Monto inválido para la clase suelta';
    END IF;

    -- Any existing ACTIVE row (plan reservation or drop-in) is a hard
    -- duplicate. A previously CANCELLED row stays as history; the new booking
    -- inserts a NEW row (the partial unique index allows it) and the
    -- cancellation audit is never repurposed or destroyed.
    IF EXISTS (
        SELECT 1 FROM public.enrollments
         WHERE student_id       = p_student_id
           AND class_id         = p_class_id
           AND reservation_date = p_reservation_date
           AND attendance_status <> 'cancelled'
    ) THEN
        RAISE EXCEPTION 'Ya estás inscripto en esta clase para ese día.';
    END IF;

    BEGIN
        INSERT INTO public.enrollments (
            studio_id, student_id, class_id, reservation_date,
            attendance_status, plan_id, payment_status
        ) VALUES (
            v_studio_id, p_student_id, p_class_id, p_reservation_date,
            'pending', NULL, 'pending'
        )
        RETURNING id INTO v_enrollment_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Ya estás inscripto en esta clase para ese día.';
    END;

    -- Payment row (expiration NULL: a drop-in has no plan period)
    INSERT INTO public.payments (
        studio_id, student_id, enrollment_id, plan_id,
        amount, payment_date, expiration_date,
        plan_details, payment_method,
        original_amount, discount_applied, surcharge_applied,
        late_payment, late_fee_applied, is_first_payment
    ) VALUES (
        v_studio_id, p_student_id, v_enrollment_id, NULL,
        v_amount, CURRENT_DATE, NULL,
        'Clase suelta - ' || COALESCE(v_activity_name, 'clase'), p_method,
        COALESCE(v_base_price, v_amount), 0.00, 0.00,
        false, false, false
    )
    RETURNING id INTO v_payment_id;

    UPDATE public.enrollments
       SET payment_status = 'paid'
     WHERE id = v_enrollment_id;

    RETURN v_enrollment_id;
END;
$$;

-- ----------------------------------------------------------------
-- 8. ADMIN: collect a pending drop-in reservation
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_dropin_payment(
    p_enrollment_id UUID,
    p_amount        NUMERIC(10,2) DEFAULT NULL,
    p_method        VARCHAR(20) DEFAULT 'efectivo'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_studio_id UUID;
    v_student_id UUID;
    v_class_id UUID;
    v_reservation_date DATE;
    v_base_price NUMERIC(10,2);
    v_activity_name VARCHAR;
    v_amount NUMERIC(10,2);
    v_payment_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Row lock: serializes concurrent admins so the pending check and the
    -- payment insert are atomic (no duplicate payments per reservation).
    SELECT e.studio_id, e.student_id, e.class_id, e.reservation_date,
           c.base_price, c.activity_name
      INTO v_studio_id, v_student_id, v_class_id, v_reservation_date,
           v_base_price, v_activity_name
      FROM public.enrollments e
      JOIN public.classes c ON c.id = e.class_id
     WHERE e.id = p_enrollment_id
       FOR UPDATE OF e;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La reserva no existe';
    END IF;

    -- Guard: caller is an admin of the studio
    IF NOT EXISTS (
        SELECT 1 FROM public.studio_members sm
        WHERE sm.studio_id = v_studio_id
          AND sm.user_id   = auth.uid()
          AND sm.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Access denied: only a studio admin can record drop-in payments';
    END IF;

    -- Guard: the reservation must be an unpaid drop-in (checked under the row
    -- lock, so a concurrent self-cancellation or second admin sees the new
    -- state instead of racing past it)
    IF NOT EXISTS (
        SELECT 1 FROM public.enrollments e
        WHERE e.id = p_enrollment_id
          AND e.payment_status = 'pending'
          AND e.plan_id IS NULL
          AND e.attendance_status <> 'cancelled'
    ) THEN
        RAISE EXCEPTION 'La reserva no está pendiente de pago (ya está pagada, es de plan o está cancelada)';
    END IF;

    v_amount := COALESCE(p_amount, v_base_price);
    IF v_amount IS NULL OR v_amount < 0 OR v_amount = 'NaN'::numeric THEN -- NaN guard
        RAISE EXCEPTION 'Monto inválido para la clase suelta';
    END IF;

    INSERT INTO public.payments (
        studio_id, student_id, enrollment_id, plan_id,
        amount, payment_date, expiration_date,
        plan_details, payment_method,
        original_amount, discount_applied, surcharge_applied,
        late_payment, late_fee_applied, is_first_payment
    ) VALUES (
        v_studio_id, v_student_id, p_enrollment_id, NULL,
        v_amount, CURRENT_DATE, NULL,
        'Clase suelta - ' || COALESCE(v_activity_name, 'clase'), p_method,
        COALESCE(v_base_price, v_amount), 0.00, 0.00,
        false, false, false
    )
    RETURNING id INTO v_payment_id;

    UPDATE public.enrollments
       SET payment_status = 'paid'
     WHERE id = p_enrollment_id;

    RETURN v_payment_id;
END;
$$;

-- ----------------------------------------------------------------
-- 9. ACTIVE COUNTS: per-class active (non-cancelled) enrollment counts
--    SECURITY DEFINER + admin/teacher guard for dashboard/calendar UIs.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_class_active_counts(
    p_studio_id UUID
)
RETURNS TABLE (class_id UUID, active_count BIGINT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members sm
        WHERE  sm.studio_id = p_studio_id
          AND  sm.user_id   = auth.uid()
          AND  sm.role IN ('admin', 'teacher')
    ) THEN
        RAISE EXCEPTION 'Access denied: solo un administrador o profesor del estudio puede ver los conteos de clases';
    END IF;

    RETURN QUERY
    SELECT c.id AS class_id,
           COUNT(e.id) FILTER (WHERE e.attendance_status <> 'cancelled') AS active_count
      FROM public.classes c
      LEFT JOIN public.enrollments e ON e.class_id = c.id
     WHERE c.studio_id = p_studio_id
     GROUP BY c.id;
END;
$$;

-- ----------------------------------------------------------------
-- 10. GRANTS (repo convention: explicit authorization inside SQL)
-- ----------------------------------------------------------------
REVOKE ALL ON FUNCTION public.class_has_capacity(UUID, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.self_enroll_dropin(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.self_cancel_enrollment(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_dropin(UUID, UUID, DATE, NUMERIC, VARCHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_dropin_payment(UUID, NUMERIC, VARCHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_class_active_counts(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.self_enroll_dropin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.self_cancel_enrollment(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sell_dropin(UUID, UUID, DATE, NUMERIC, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_dropin_payment(UUID, NUMERIC, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_class_active_counts(UUID) TO authenticated;

COMMIT;
