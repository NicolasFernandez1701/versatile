-- ==========================================
-- VERSATILE - MIGRATION 009: Atomic plan/payment RPCs
-- ==========================================
-- Purpose : Close the declared transaction gap in assignStudentPlan and
--           recordPayment. Both flows used to write 2-3 separate statements
--           from the client (payment insert, profile update, plan_changes
--           audit row); a failure between them left an assignment without
--           its audit trail. These SECURITY DEFINER RPCs perform each flow
--           in a single transaction: either everything happens or nothing.
-- Safety  : Additive (two new functions). No table or column changes. The
--           client keeps computing is_first_payment / payment_date / amounts;
--           only the write ordering moves server-side.
-- Idempotent: Safe to re-run — CREATE OR REPLACE FUNCTION.
-- ==========================================

BEGIN;

-- ==========================================
-- SECTION 1 — record_payment RPC
-- ==========================================
-- Atomic replacement of financesService.recordPayment: inserts the payment,
-- updates the student profile (expiration + optional plan assignment) and
-- writes the plan_changes audit row in one transaction.

CREATE OR REPLACE FUNCTION public.record_payment(
    p_studio_id        UUID,
    p_student_id       UUID,
    p_plan_id          UUID,
    p_amount           NUMERIC(10, 2),
    p_expiration_date  DATE,
    p_plan_details     VARCHAR(255),
    p_payment_method   VARCHAR(20),
    p_original_amount  NUMERIC(10, 2),
    p_discount_applied NUMERIC(10, 2),
    p_surcharge_applied NUMERIC(10, 2),
    p_late_payment     BOOLEAN,
    p_late_fee_applied BOOLEAN,
    p_is_first_payment BOOLEAN,
    p_new_plan_id      UUID,
    -- Defaults must trail: Postgres rejects a required parameter after one
    -- with a default (42P13). The client calls by name, so order is free.
    p_payment_date     DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_payment_id     UUID;
    v_plan_change_id UUID;
    v_old_plan_id    UUID;
BEGIN
    -- Guard: caller must belong to the requested studio
    IF p_studio_id NOT IN (SELECT public.auth_studio_ids()) THEN
        RAISE EXCEPTION 'Access denied: studio not accessible to current user';
    END IF;

    -- Guard: the target must be a student of that studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.profiles
        WHERE  id        = p_student_id
          AND  studio_id = p_studio_id
          AND  role      = 'student'
    ) THEN
        RAISE EXCEPTION 'Student % does not belong to studio %', p_student_id, p_studio_id;
    END IF;

    -- Read the current plan first so the audit row records the old plan.
    SELECT plan_id INTO v_old_plan_id FROM public.profiles WHERE id = p_student_id;

    INSERT INTO public.payments (
        studio_id, student_id, plan_id, amount, payment_date, expiration_date,
        plan_details, payment_method, original_amount, discount_applied,
        surcharge_applied, late_payment, late_fee_applied, is_first_payment
    ) VALUES (
        p_studio_id, p_student_id, p_plan_id, p_amount, p_payment_date,
        p_expiration_date, p_plan_details, p_payment_method, p_original_amount,
        p_discount_applied, p_surcharge_applied, p_late_payment,
        p_late_fee_applied, p_is_first_payment
    )
    RETURNING id INTO v_payment_id;

    IF p_new_plan_id IS NOT NULL THEN
        UPDATE public.profiles
           SET plan_id            = p_new_plan_id,
               plan_expiration_date = p_expiration_date
         WHERE id = p_student_id;

        INSERT INTO public.plan_changes (
            profile_id, old_plan_id, new_plan_id, changed_by, payment_id
        ) VALUES (
            p_student_id, v_old_plan_id, p_new_plan_id, auth.uid(), v_payment_id
        )
        RETURNING id INTO v_plan_change_id;
    ELSE
        UPDATE public.profiles
           SET plan_expiration_date = p_expiration_date
         WHERE id = p_student_id;
    END IF;

    RETURN jsonb_build_object(
        'payment_id',     v_payment_id,
        'plan_change_id', v_plan_change_id
    );
END;
$$;

-- ==========================================
-- SECTION 2 — assign_student_plan RPC
-- ==========================================
-- Atomic replacement of usersService.assignStudentPlan: assigns the plan with
-- the month-end expiration convention and writes the audit row in one
-- transaction. A failed call leaves NO partial state.

CREATE OR REPLACE FUNCTION public.assign_student_plan(
    p_studio_id   UUID,
    p_student_id  UUID,
    p_new_plan_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old_plan_id    UUID;
    v_plan_change_id UUID;
BEGIN
    -- Guard: caller must belong to the requested studio
    IF p_studio_id NOT IN (SELECT public.auth_studio_ids()) THEN
        RAISE EXCEPTION 'Access denied: studio not accessible to current user';
    END IF;

    -- Guard: the target must be a student of that studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.profiles
        WHERE  id        = p_student_id
          AND  studio_id = p_studio_id
          AND  role      = 'student'
    ) THEN
        RAISE EXCEPTION 'Student % does not belong to studio %', p_student_id, p_studio_id;
    END IF;

    SELECT plan_id INTO v_old_plan_id FROM public.profiles WHERE id = p_student_id;

    UPDATE public.profiles
       SET plan_id              = p_new_plan_id,
           plan_expiration_date = (date_trunc('month', now()) + interval '1 month' - interval '1 day')::date
     WHERE id = p_student_id;

    INSERT INTO public.plan_changes (
        profile_id, old_plan_id, new_plan_id, changed_by, payment_id
    ) VALUES (
        p_student_id, v_old_plan_id, p_new_plan_id, auth.uid(), NULL
    )
    RETURNING id INTO v_plan_change_id;

    RETURN jsonb_build_object(
        'old_plan_id',     v_old_plan_id,
        'plan_change_id',  v_plan_change_id
    );
END;
$$;

COMMIT;

-- ==========================================
-- END OF MIGRATION 009
-- ==========================================
-- Summary of changes:
--   1. RPC public.record_payment(...15 params) RETURNS JSONB
--      - { payment_id, plan_change_id } — plan_change_id null when no assignment
--   2. RPC public.assign_student_plan(p_studio_id, p_student_id, p_new_plan_id) RETURNS JSONB
--      - { old_plan_id, plan_change_id }; audit row always written
--   3. Both enforce studio-membership and student-of-studio guards
