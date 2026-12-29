-- ============================================================
-- MIGRATION 013: STUDENT SELF-CANCELLATION 30-MINUTE CUTOFF
-- ============================================================
-- Purpose:
--   A student can no longer self-cancel an enrollment once the class starts
--   in less than 30 minutes (or has already started / is in the past). The
--   cutoff is measured from the class start time in the studio's region.
--   Enrollment row stays as a logical cancellation (audit preserved).
-- Safety: idempotent (CREATE OR REPLACE FUNCTION only); no table, column or
--   policy changes. SECURITY DEFINER with the same ownership/scoping guards
--   plus the time cutoff, and explicit REVOKE/GRANT grants.
-- ============================================================

BEGIN;

-- ----------------------------------------------------------------
-- STUDENT: logical self-cancellation (keeps the row for the teacher)
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.self_cancel_enrollment(p_enrollment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reservation_date DATE;
    v_start_time       TIME;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Strictly future: a same-day reservation can only be managed by the admin
    -- (it may already have been attended or must be recorded as a debt).
    -- Row lock on the enrollment while reading its class so the scope,
    -- payment and cutoff guards are evaluated against one stable row.
    SELECT e.reservation_date, c.start_time
      INTO v_reservation_date, v_start_time
      FROM public.enrollments e
      JOIN public.classes c ON c.id = e.class_id
     WHERE e.id                = p_enrollment_id
       AND e.student_id        = auth.uid()
       AND e.attendance_status = 'pending'
       -- Owner decision (2026-12-29): the 30-minute cutoff REPLACES the
       -- former 'future days only' guard; same-day cancellations are
       -- allowed while more than 30 minutes remain before class time.
       AND e.payment_status IS DISTINCT FROM 'paid'
       FOR UPDATE OF e;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se canceló ninguna inscripción (no existe o no es tuya)';
    END IF;

    -- Cutoff: no self-cancellation within 30 minutes of class start.
    -- The class wall time is interpreted in the studio's region; this matches
    -- the worker's STUDIO_TIMEZONE convention for this product (Uruguay is
    -- fixed UTC-3, no DST).
    IF (v_reservation_date + v_start_time) AT TIME ZONE 'America/Montevideo'
       <= now() + interval '30 minutes' THEN
        RAISE EXCEPTION 'Las cancelaciones se permiten hasta 30 minutos antes de la clase.';
    END IF;

    UPDATE public.enrollments
       SET attendance_status = 'cancelled',
           cancelled_at      = now(),
           cancelled_by      = auth.uid()
     WHERE id = p_enrollment_id;
END;
$$;

-- ----------------------------------------------------------------
-- GRANTS (repo convention: explicit authorization inside SQL)
-- ----------------------------------------------------------------
REVOKE ALL ON FUNCTION public.self_cancel_enrollment(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.self_cancel_enrollment(UUID) TO authenticated;

COMMIT;
