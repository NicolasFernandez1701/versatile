-- ==========================================
-- VERSATILE - MIGRATION 010: Security Hardening (pre-public launch)
-- ==========================================
-- Purpose : Close every privilege-escalation and data-exposure path before
--           opening the app to the general public:
--             1. Invitation-only signup: new public.studio_invitations table
--                and a rewritten handle_new_user trigger that resolves role
--                and studio_id ONLY from a pending invitation, ignoring
--                raw_user_meta_data.role / .studio_id entirely.
--             2. Revoke the client INSERT path on studio_members and move the
--                "add me as teacher of my own studio" flow into the
--                admin-guarded link_self_as_teacher RPC.
--             3. Admin-guarded create_member_invitation RPC.
--             4. Column-scoped self-update on profiles (full_name, phone) plus
--                a self-guarded complete_onboarding RPC, because
--                has_completed_onboarding is no longer client-writable.
--             5. Role-scoped RLS: writes on payments, commissions, classes,
--                enrollments, plans, plan_activities, specialties,
--                plan_changes, student_details and teacher_details become
--                admin-of-studio only; students keep read-only self-scope,
--                admins+teachers keep studio-wide reads.
--             6. Admin-of-studio guards + REVOKE/GRANT on the financial RPCs
--                (record_payment, assign_student_plan, get_financial_balance).
--             7. Student self-booking on enrollments moves into the self_enroll
--                RPC (admin OR self, own studio only; derived studio_id, forced
--                pending status, NULL plan_id) plus attendance marking, admin
--                profile edit and student onboarding RPCs (mark_attendance,
--                update_member_profile, save_student_onboarding_details).
-- Safety  : Additive and non-destructive. No table/column drops, no data
--           migration, no new extensions, no destructive statements. Every
--           policy keeps the tenant match against public.auth_studio_ids() so
--           cross-tenant leaks stay closed.
-- Idempotent: Safe to re-run — CREATE TABLE IF NOT EXISTS,
--           CREATE UNIQUE INDEX IF NOT EXISTS, DROP POLICY IF EXISTS +
--           CREATE POLICY, CREATE OR REPLACE FUNCTION and re-runnable
--           REVOKE/GRANT.
-- ==========================================

BEGIN;

-- ==========================================
-- SECTION 1 — studio_invitations table + RLS
-- ==========================================
-- Invitations are the ONLY way to obtain a role. handle_new_user consumes a
-- pending row to resolve role + studio_id server-side; the client can never
-- pick either of them at signup.

CREATE TABLE IF NOT EXISTS public.studio_invitations (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Normalized at write time: create_member_invitation lower()+trim()s the
    -- email and the CHECK rejects any non-normalized value.
    email       TEXT        NOT NULL CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    studio_id   UUID        NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    role        TEXT        NOT NULL CHECK (role IN ('teacher', 'student')),
    created_by  UUID        REFERENCES auth.users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    expires_at  TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
    consumed_at TIMESTAMPTZ
);

-- One unconsumed invitation per (email, studio). Also the lookup index used by
-- handle_new_user (leading column is lower(email)).
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_invitations_unique_unconsumed
    ON public.studio_invitations (lower(email), studio_id)
    WHERE consumed_at IS NULL;

-- Supports admin listings and the consume path by studio.
CREATE INDEX IF NOT EXISTS idx_studio_invitations_studio
    ON public.studio_invitations (studio_id);

ALTER TABLE public.studio_invitations ENABLE ROW LEVEL SECURITY;

-- Admins of the studio can read the invitations of their own studio only.
DROP POLICY IF EXISTS studio_invitations_admin_select ON public.studio_invitations;
CREATE POLICY studio_invitations_admin_select ON public.studio_invitations
    FOR SELECT TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = studio_invitations.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- Admins of the studio can create invitations for their own studio only.
-- The create_member_invitation RPC (section 5) is the supported path; this
-- policy keeps a direct admin insert possible without widening access.
DROP POLICY IF EXISTS studio_invitations_admin_insert ON public.studio_invitations;
CREATE POLICY studio_invitations_admin_insert ON public.studio_invitations
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = studio_invitations.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- Admins of the studio can delete (revoke) invitations of their own studio.
DROP POLICY IF EXISTS studio_invitations_admin_delete ON public.studio_invitations;
CREATE POLICY studio_invitations_admin_delete ON public.studio_invitations
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = studio_invitations.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- No UPDATE policy on purpose: consumption only happens inside the
-- SECURITY DEFINER trigger and the create_member_invitation RPC.

-- ==========================================
-- SECTION 1b — Schema drift self-heal (live-DB column backfill)
-- ==========================================
-- Two tables referenced by the policies below lack studio_id in some live
-- databases:
--   * student_details: created before the repo existed; no migration ever
--     added the column (migration 001 only added RLS via JOIN).
--   * plan_changes: created by migration 003 WITHOUT the column; the repo's
--     schema.sql mirror did declare it, so this backfills production to the
--     declared shape.
-- Run before any policy references these columns. Idempotent: ADD COLUMN IF
-- NOT EXISTS + guarded UPDATEs.

ALTER TABLE public.student_details
    ADD COLUMN IF NOT EXISTS studio_id UUID REFERENCES public.studios(id);

-- Backfill: the member's studio (any membership row of the profile owner).
UPDATE public.student_details sd
   SET studio_id = sm.studio_id
  FROM public.studio_members sm
 WHERE sm.user_id = sd.profile_id
   AND sd.studio_id IS NULL;

ALTER TABLE public.plan_changes
    ADD COLUMN IF NOT EXISTS studio_id UUID REFERENCES public.studios(id);

-- Backfill: the target plan's studio is the authoritative tenant for a plan
-- change; fall back to the subject profile's membership.
UPDATE public.plan_changes pc
   SET studio_id = pl.studio_id
  FROM public.plans pl
 WHERE pl.id = pc.new_plan_id
   AND pc.studio_id IS NULL;

UPDATE public.plan_changes pc
   SET studio_id = sm.studio_id
  FROM public.studio_members sm
 WHERE sm.user_id = pc.profile_id
   AND pc.studio_id IS NULL;

-- NOTE: schema.sql declares student_details.studio_id as NOT NULL for fresh
-- installs. On live DBs we leave the column nullable (no SET NOT NULL here) so
-- orphan rows whose profile lost its membership never abort this migration.

-- ==========================================
-- SECTION 2 — handle_new_user: invitation-only signup
-- ==========================================
-- role and studio_id are resolved ONLY from a pending invitation matching the
-- signup email. raw_user_meta_data.role and .studio_id are ignored entirely;
-- only full_name and phone are still read from the metadata.
-- No valid invitation => the trigger raises, aborting the auth.users insert, so
-- the signup is rejected by construction.
-- The invitation is marked consumed in the same transaction as the profile
-- creation: either both happen or neither does.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_invitation_id UUID;
    v_studio_id     UUID;
    v_role          VARCHAR(20);
BEGIN
    -- Resolve the pending invitation. FOR UPDATE locks the row so two
    -- concurrent signups for the same email cannot consume the same invitation.
    SELECT si.id, si.studio_id, si.role
      INTO v_invitation_id, v_studio_id, v_role
      FROM public.studio_invitations si
     WHERE lower(si.email) = lower(NEW.email)
       AND si.consumed_at IS NULL
       AND si.expires_at > now()
     ORDER BY si.created_at DESC
     LIMIT 1
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Solo se puede registrarse con una invitación pendiente. Solicitá una al administrador de tu estudio.';
    END IF;

    -- Consume the invitation atomically inside the signup transaction.
    UPDATE public.studio_invitations
       SET consumed_at = now()
     WHERE id = v_invitation_id;

    -- Create the public profile (role kept for backward-compat during transition).
    INSERT INTO public.profiles (id, full_name, role, email, phone, studio_id)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        v_role,
        NEW.email,
        NEW.raw_user_meta_data->>'phone',
        v_studio_id
    );

    -- Create studio membership.
    INSERT INTO public.studio_members (studio_id, user_id, role)
    VALUES (v_studio_id, NEW.id, v_role)
    ON CONFLICT (studio_id, user_id, role) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ==========================================
-- SECTION 3 — Revoke the client INSERT path on studio_members
-- ==========================================
-- With RLS enabled and no INSERT policy left, authenticated client inserts are
-- denied. The only remaining write paths are SECURITY DEFINER functions
-- (handle_new_user, link_self_as_teacher) and service_role.
DROP POLICY IF EXISTS studio_members_insert_self ON public.studio_members;

-- ==========================================
-- SECTION 4 — link_self_as_teacher RPC
-- ==========================================
-- Replaces the revoked client INSERT on studio_members for the owner flow
-- "add me as teacher of my own studio". Admin-guarded: the caller must already
-- hold an admin membership in p_studio_id. Idempotent: re-linking is a no-op.
CREATE OR REPLACE FUNCTION public.link_self_as_teacher(p_studio_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_admin BOOLEAN;
BEGIN
    -- Guard: caller must hold an admin membership in the requested studio
    SELECT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) INTO v_is_admin;

    IF NOT COALESCE(v_is_admin, false) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede agregarse como profesor';
    END IF;

    INSERT INTO public.studio_members (studio_id, user_id, role)
    VALUES (p_studio_id, auth.uid(), 'teacher')
    ON CONFLICT (studio_id, user_id, role) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.link_self_as_teacher(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_self_as_teacher(UUID) TO authenticated;

-- ==========================================
-- SECTION 5 — create_member_invitation RPC
-- ==========================================
-- Admin-guarded invitation creation. Normalizes the email to lower+trim,
-- refuses to invite an email that already has a membership in the studio, and
-- expires any previous unconsumed invitation for the same email+studio so the
-- unique partial index never blocks a re-invite.
CREATE OR REPLACE FUNCTION public.create_member_invitation(
    p_email     TEXT,
    p_role      TEXT,
    p_studio_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email         TEXT;
    v_invitation_id UUID;
BEGIN
    -- Guard: caller must hold an admin membership in the requested studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede crear invitaciones';
    END IF;

    -- Guard: only teacher/student can be invited (admin is never self-assigned)
    IF p_role IS NULL OR p_role NOT IN ('teacher', 'student') THEN
        RAISE EXCEPTION 'Rol inválido: debe ser teacher o student';
    END IF;

    v_email := lower(trim(COALESCE(p_email, '')));

    IF v_email = '' THEN
        RAISE EXCEPTION 'El email es obligatorio';
    END IF;

    -- Guard: the email must not already belong to a member of this studio
    IF EXISTS (
        SELECT 1
        FROM   public.profiles p
        JOIN   public.studio_members sm ON sm.user_id = p.id
        WHERE  sm.studio_id = p_studio_id
          AND  lower(p.email) = v_email
    ) THEN
        RAISE EXCEPTION 'Ese email ya pertenece a un miembro del estudio';
    END IF;

    -- Expire previous unconsumed invitations for the same email+studio
    UPDATE public.studio_invitations
       SET consumed_at = now()
     WHERE studio_id = p_studio_id
       AND lower(email) = v_email
       AND consumed_at IS NULL;

    INSERT INTO public.studio_invitations (email, studio_id, role, created_by)
    VALUES (v_email, p_studio_id, p_role, auth.uid())
    RETURNING id INTO v_invitation_id;

    RETURN v_invitation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_member_invitation(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_member_invitation(TEXT, TEXT, UUID) TO authenticated;

-- ==========================================
-- SECTION 6 — Column-scoped profiles self-update
-- ==========================================
-- Column grants are the real guard: authenticated can only UPDATE full_name
-- and phone on public.profiles. role, studio_id, plan_id, plan_expiration_date,
-- promotion_* and has_completed_onboarding become client-immutable and change
-- only through SECURITY DEFINER RPCs (record_payment, assign_student_plan,
-- save_teacher_onboarding_details, complete_onboarding).
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- complete_onboarding: replaces the direct client update of
-- profiles.has_completed_onboarding (no longer writable through the column
-- grant above). Guarded to self: it only ever flags the caller's own profile.
CREATE OR REPLACE FUNCTION public.complete_onboarding()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    UPDATE public.profiles
       SET has_completed_onboarding = true
     WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.complete_onboarding() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_onboarding() TO authenticated;

-- ==========================================
-- SECTION 7 — Role-scoped RLS policies
-- ==========================================
-- Writes (INSERT/UPDATE/DELETE) on payments, commissions, classes,
-- enrollments, plans, student_details and teacher_details become
-- admin-of-studio only. Tenant scoping (auth_studio_ids()) is kept on EVERY
-- policy so cross-tenant leaks stay impossible.
-- Reads keep the studio scope and add self-scope where the target model grants
-- it (payments, student_details, teacher_details, commissions).

-- ---------- plans ----------
-- SELECT stays member-wide (plans_tenant_select, unchanged).
DROP POLICY IF EXISTS plans_tenant_insert ON public.plans;
DROP POLICY IF EXISTS plans_tenant_update ON public.plans;
DROP POLICY IF EXISTS plans_tenant_delete ON public.plans;

DROP POLICY IF EXISTS plans_admin_insert ON public.plans;
CREATE POLICY plans_admin_insert ON public.plans
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plans.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS plans_admin_update ON public.plans;
CREATE POLICY plans_admin_update ON public.plans
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plans.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plans.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS plans_admin_delete ON public.plans;
CREATE POLICY plans_admin_delete ON public.plans
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plans.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- classes ----------
-- SELECT stays member-wide (classes_tenant_select, unchanged).
DROP POLICY IF EXISTS classes_tenant_insert ON public.classes;
DROP POLICY IF EXISTS classes_tenant_update ON public.classes;
DROP POLICY IF EXISTS classes_tenant_delete ON public.classes;

DROP POLICY IF EXISTS classes_admin_insert ON public.classes;
CREATE POLICY classes_admin_insert ON public.classes
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = classes.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS classes_admin_update ON public.classes;
CREATE POLICY classes_admin_update ON public.classes
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = classes.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = classes.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS classes_admin_delete ON public.classes;
CREATE POLICY classes_admin_delete ON public.classes
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = classes.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- enrollments ----------
-- SELECT stays member-wide (enrollments_tenant_select, unchanged).
DROP POLICY IF EXISTS enrollments_tenant_insert ON public.enrollments;
DROP POLICY IF EXISTS enrollments_tenant_update ON public.enrollments;
DROP POLICY IF EXISTS enrollments_tenant_delete ON public.enrollments;

DROP POLICY IF EXISTS enrollments_admin_insert ON public.enrollments;
CREATE POLICY enrollments_admin_insert ON public.enrollments
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = enrollments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS enrollments_admin_update ON public.enrollments;
CREATE POLICY enrollments_admin_update ON public.enrollments
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = enrollments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = enrollments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS enrollments_admin_delete ON public.enrollments;
CREATE POLICY enrollments_admin_delete ON public.enrollments
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = enrollments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- Student self-booking: DELETE of own enrollment stays a self-scoped policy;
-- self INSERT is replaced by the SECURITY DEFINER RPC self_enroll(p_class_id)
-- (section 8b), which derives studio_id from the class, forces
-- attendance_status = 'pending' and plan_id = NULL, and rejects duplicates.
-- Admin INSERT/UPDATE/DELETE policies above remain in force (admin keeps full
-- control, e.g. freeing the spot of an absent student).
DROP POLICY IF EXISTS enrollments_self_insert ON public.enrollments;

DROP POLICY IF EXISTS enrollments_self_delete ON public.enrollments;
CREATE POLICY enrollments_self_delete ON public.enrollments
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = enrollments.student_id
              AND p.id = auth.uid()
        )
        AND EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = enrollments.class_id
              AND c.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    );

-- ---------- payments ----------
-- SELECT: admin or teacher of the studio, OR own rows (student self-scope).
DROP POLICY IF EXISTS payments_select ON public.payments;
DROP POLICY IF EXISTS payments_tenant_select ON public.payments;
CREATE POLICY payments_select ON public.payments
    FOR SELECT TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND (
            EXISTS (
                SELECT 1 FROM public.studio_members sm
                WHERE sm.studio_id = payments.studio_id
                  AND sm.user_id   = auth.uid()
                  AND sm.role      IN ('admin', 'teacher')
            )
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = payments.student_id
                  AND p.id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS payments_tenant_insert ON public.payments;
DROP POLICY IF EXISTS payments_tenant_update ON public.payments;
DROP POLICY IF EXISTS payments_tenant_delete ON public.payments;

DROP POLICY IF EXISTS payments_admin_insert ON public.payments;
CREATE POLICY payments_admin_insert ON public.payments
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = payments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS payments_admin_update ON public.payments;
CREATE POLICY payments_admin_update ON public.payments
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = payments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = payments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS payments_admin_delete ON public.payments;
CREATE POLICY payments_admin_delete ON public.payments
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = payments.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- commissions ----------
-- SELECT: admin of the studio (studio-wide), OR own rows (teacher self-scope).
DROP POLICY IF EXISTS commissions_select ON public.commissions;
DROP POLICY IF EXISTS commissions_tenant_select ON public.commissions;
CREATE POLICY commissions_select ON public.commissions
    FOR SELECT TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND (
            EXISTS (
                SELECT 1 FROM public.studio_members sm
                WHERE sm.studio_id = commissions.studio_id
                  AND sm.user_id   = auth.uid()
                  AND sm.role      = 'admin'
            )
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = commissions.teacher_id
                  AND p.id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS commissions_tenant_insert ON public.commissions;
DROP POLICY IF EXISTS commissions_tenant_update ON public.commissions;
DROP POLICY IF EXISTS commissions_tenant_delete ON public.commissions;

DROP POLICY IF EXISTS commissions_admin_insert ON public.commissions;
CREATE POLICY commissions_admin_insert ON public.commissions
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = commissions.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS commissions_admin_update ON public.commissions;
CREATE POLICY commissions_admin_update ON public.commissions
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = commissions.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = commissions.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS commissions_admin_delete ON public.commissions;
CREATE POLICY commissions_admin_delete ON public.commissions
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = commissions.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- student_details ----------
-- SELECT: admin/teacher of the studio OR own row (student self-scope).
DROP POLICY IF EXISTS student_details_select ON public.student_details;
DROP POLICY IF EXISTS student_details_tenant_select ON public.student_details;
CREATE POLICY student_details_select ON public.student_details
    FOR SELECT TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND (
            EXISTS (
                SELECT 1 FROM public.studio_members sm
                WHERE sm.studio_id = student_details.studio_id
                  AND sm.user_id   = auth.uid()
                  AND sm.role      IN ('admin', 'teacher')
            )
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = student_details.profile_id
                  AND p.id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS student_details_tenant_insert ON public.student_details;
DROP POLICY IF EXISTS student_details_tenant_update ON public.student_details;

DROP POLICY IF EXISTS student_details_admin_insert ON public.student_details;
CREATE POLICY student_details_admin_insert ON public.student_details
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = student_details.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS student_details_admin_update ON public.student_details;
CREATE POLICY student_details_admin_update ON public.student_details
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = student_details.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = student_details.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- teacher_details ----------
-- SELECT: admin/teacher of the studio OR own row (teacher self-scope).
DROP POLICY IF EXISTS teacher_details_select ON public.teacher_details;
DROP POLICY IF EXISTS teacher_details_tenant_select ON public.teacher_details;
CREATE POLICY teacher_details_select ON public.teacher_details
    FOR SELECT TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND (
            EXISTS (
                SELECT 1 FROM public.studio_members sm
                WHERE sm.studio_id = teacher_details.studio_id
                  AND sm.user_id   = auth.uid()
                  AND sm.role      IN ('admin', 'teacher')
            )
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = teacher_details.profile_id
                  AND p.id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS teacher_details_tenant_insert ON public.teacher_details;
DROP POLICY IF EXISTS teacher_details_tenant_update ON public.teacher_details;

DROP POLICY IF EXISTS teacher_details_admin_insert ON public.teacher_details;
CREATE POLICY teacher_details_admin_insert ON public.teacher_details
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = teacher_details.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS teacher_details_admin_update ON public.teacher_details;
CREATE POLICY teacher_details_admin_update ON public.teacher_details
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = teacher_details.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = teacher_details.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- plan_activities ----------
-- SELECT stays member-wide (plan_activities_tenant_select, unchanged).
-- Writes (INSERT/UPDATE/DELETE) become admin-of-studio only (students write
-- nothing). Tenant scoping is kept on every policy.
DROP POLICY IF EXISTS plan_activities_tenant_insert ON public.plan_activities;
DROP POLICY IF EXISTS plan_activities_tenant_update ON public.plan_activities;
DROP POLICY IF EXISTS plan_activities_tenant_delete ON public.plan_activities;

DROP POLICY IF EXISTS plan_activities_admin_insert ON public.plan_activities;
CREATE POLICY plan_activities_admin_insert ON public.plan_activities
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plan_activities.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS plan_activities_admin_update ON public.plan_activities;
CREATE POLICY plan_activities_admin_update ON public.plan_activities
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plan_activities.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plan_activities.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS plan_activities_admin_delete ON public.plan_activities;
CREATE POLICY plan_activities_admin_delete ON public.plan_activities
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = plan_activities.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- specialties ----------
-- SELECT stays member-wide (specialties_tenant_select, unchanged).
-- Writes (INSERT/UPDATE/DELETE) become admin-of-studio only (students write
-- nothing). Tenant scoping is kept on every policy.
DROP POLICY IF EXISTS specialties_tenant_insert ON public.specialties;
DROP POLICY IF EXISTS specialties_tenant_update ON public.specialties;
DROP POLICY IF EXISTS specialties_tenant_delete ON public.specialties;

DROP POLICY IF EXISTS specialties_admin_insert ON public.specialties;
CREATE POLICY specialties_admin_insert ON public.specialties
    FOR INSERT TO authenticated
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = specialties.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS specialties_admin_update ON public.specialties;
CREATE POLICY specialties_admin_update ON public.specialties
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = specialties.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    )
    WITH CHECK (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = specialties.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

DROP POLICY IF EXISTS specialties_admin_delete ON public.specialties;
CREATE POLICY specialties_admin_delete ON public.specialties
    FOR DELETE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members sm
            WHERE sm.studio_id = specialties.studio_id
              AND sm.user_id   = auth.uid()
              AND sm.role      = 'admin'
        )
    );

-- ---------- plan_changes ----------
-- SELECT stays member-wide (plan_changes_tenant_select, unchanged).
-- Writes (INSERT/UPDATE/DELETE) become admin-of-studio only. plan_changes has
-- no studio_id column: the scope is resolved through the target profile's
-- studio_members row, matching the studio where the caller holds admin.
-- Normal writes already go through the admin-guarded SECURITY DEFINER RPCs
-- (record_payment, assign_student_plan), which bypass RLS.
DROP POLICY IF EXISTS plan_changes_tenant_insert ON public.plan_changes;
DROP POLICY IF EXISTS plan_changes_tenant_update ON public.plan_changes;
DROP POLICY IF EXISTS plan_changes_tenant_delete ON public.plan_changes;

DROP POLICY IF EXISTS plan_changes_admin_insert ON public.plan_changes;
CREATE POLICY plan_changes_admin_insert ON public.plan_changes
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM   public.studio_members target
            JOIN   public.studio_members me
              ON me.studio_id = target.studio_id
             AND me.user_id   = auth.uid()
             AND me.role      = 'admin'
            WHERE target.user_id = plan_changes.profile_id
              AND target.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    );

DROP POLICY IF EXISTS plan_changes_admin_update ON public.plan_changes;
CREATE POLICY plan_changes_admin_update ON public.plan_changes
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM   public.studio_members target
            JOIN   public.studio_members me
              ON me.studio_id = target.studio_id
             AND me.user_id   = auth.uid()
             AND me.role      = 'admin'
            WHERE target.user_id = plan_changes.profile_id
              AND target.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM   public.studio_members target
            JOIN   public.studio_members me
              ON me.studio_id = target.studio_id
             AND me.user_id   = auth.uid()
             AND me.role      = 'admin'
            WHERE target.user_id = plan_changes.profile_id
              AND target.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    );

DROP POLICY IF EXISTS plan_changes_admin_delete ON public.plan_changes;
CREATE POLICY plan_changes_admin_delete ON public.plan_changes
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM   public.studio_members target
            JOIN   public.studio_members me
              ON me.studio_id = target.studio_id
             AND me.user_id   = auth.uid()
             AND me.role      = 'admin'
            WHERE target.user_id = plan_changes.profile_id
              AND target.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    );

-- ==========================================
-- SECTION 8 — Financial RPC guards (admin-of-studio)
-- ==========================================
-- The three financial RPCs are SECURITY DEFINER, so the existing membership
-- guard alone let any member (student/teacher) write payments and plans.
-- Each function gains an admin-of-studio guard right after the membership
-- guard, and loses PUBLIC execute in favour of authenticated only.
-- Signatures are unchanged from migration 009 / schema.sql (calls are by name).

CREATE OR REPLACE FUNCTION public.get_financial_balance(
    query_year  INT,
    query_month INT,
    p_studio_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    result JSONB;
BEGIN
    -- Guard: caller must belong to the requested studio
    IF p_studio_id NOT IN (SELECT public.auth_studio_ids()) THEN
        RAISE EXCEPTION 'Access denied: studio not accessible to current user';
    END IF;

    -- Guard: caller must hold an admin membership in the requested studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede consultar el balance financiero';
    END IF;

    SELECT jsonb_build_object(
        'monthlyTotal', COALESCE((
            SELECT SUM(amount)
            FROM   public.payments
            WHERE  studio_id = p_studio_id
              AND  EXTRACT(YEAR  FROM payment_date) = query_year
              AND  EXTRACT(MONTH FROM payment_date) = query_month
        ), 0),

        'annualTotal', COALESCE((
            SELECT SUM(amount)
            FROM   public.payments
            WHERE  studio_id = p_studio_id
              AND  EXTRACT(YEAR FROM payment_date) = query_year
        ), 0),

        'monthlyByPlan', COALESCE((
            SELECT jsonb_object_agg(plan_name, total)
            FROM (
                SELECT COALESCE(split_part(plan_details, ' - ', 1), 'Otros') AS plan_name,
                       SUM(amount) AS total
                FROM   public.payments
                WHERE  studio_id = p_studio_id
                  AND  EXTRACT(YEAR  FROM payment_date) = query_year
                  AND  EXTRACT(MONTH FROM payment_date) = query_month
                GROUP BY 1
            ) sub
        ), '{}'::jsonb),

        'annualByPlan', COALESCE((
            SELECT jsonb_object_agg(plan_name, total)
            FROM (
                SELECT COALESCE(split_part(plan_details, ' - ', 1), 'Otros') AS plan_name,
                       SUM(amount) AS total
                FROM   public.payments
                WHERE  studio_id = p_studio_id
                  AND  EXTRACT(YEAR FROM payment_date) = query_year
                GROUP BY 1
            ) sub
        ), '{}'::jsonb)
    ) INTO result;

    RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_financial_balance(INT, INT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_financial_balance(INT, INT, UUID) TO authenticated;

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

    -- Guard: caller must hold an admin membership in the requested studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede registrar pagos';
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

REVOKE ALL ON FUNCTION public.record_payment(UUID, UUID, UUID, NUMERIC, DATE, VARCHAR, VARCHAR, NUMERIC, NUMERIC, NUMERIC, BOOLEAN, BOOLEAN, BOOLEAN, UUID, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_payment(UUID, UUID, UUID, NUMERIC, DATE, VARCHAR, VARCHAR, NUMERIC, NUMERIC, NUMERIC, BOOLEAN, BOOLEAN, BOOLEAN, UUID, DATE) TO authenticated;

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

    -- Guard: caller must hold an admin membership in the requested studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede asignar planes';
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
        'old_plan_id',    v_old_plan_id,
        'plan_change_id', v_plan_change_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.assign_student_plan(UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_student_plan(UUID, UUID, UUID) TO authenticated;

-- ==========================================
-- SECTION 8b — Attendance, admin profile edit, student onboarding RPCs
-- ==========================================

-- mark_attendance: teacher of the class OR admin of the enrollment's studio.
-- A column GRANT cannot differ per row, so the per-row permission lives in this
-- RPC instead of an UPDATE policy on enrollments. Only attendance_status is
-- touched. Status values mirror the enrollments CHECK constraint; the client
-- already maps 'present' -> 'attended' before calling.
CREATE OR REPLACE FUNCTION public.mark_attendance(
    p_enrollment_id   UUID,
    p_attendance_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Guard: caller must be an admin of the enrollment's studio
    -- OR the teacher that owns the enrollment's class
    IF NOT EXISTS (
        SELECT 1
        FROM   public.enrollments e
        JOIN   public.studio_members me
          ON me.studio_id = e.studio_id
         AND me.user_id   = auth.uid()
         AND me.role      = 'admin'
        WHERE e.id = p_enrollment_id
    ) AND NOT EXISTS (
        SELECT 1
        FROM   public.enrollments e
        JOIN   public.classes c ON c.id = e.class_id
        WHERE e.id = p_enrollment_id
          AND c.teacher_id = auth.uid()
          AND c.studio_id = ANY(SELECT public.auth_studio_ids())
          AND e.studio_id = c.studio_id
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio o el profesor de la clase puede marcar asistencia';
    END IF;

    -- Guard: allowed attendance values (enrollments.attendance_status CHECK)
    IF p_attendance_status IS NULL
       OR p_attendance_status NOT IN ('pending', 'attended', 'absent', 'cancelled') THEN
        RAISE EXCEPTION 'Estado de asistencia inválido: debe ser pending, attended, absent o cancelled';
    END IF;

    UPDATE public.enrollments
       SET attendance_status = p_attendance_status
     WHERE id = p_enrollment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_attendance(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_attendance(UUID, TEXT) TO authenticated;

-- self_enroll: replaces the client INSERT policy on enrollments. A student can
-- only enroll themselves in a class of their own studio; studio_id is derived
-- from the class (never trusted from the client), attendance_status is forced
-- to 'pending' and plan_id stays NULL. DELETE of own enrollment keeps the
-- enrollments_self_delete policy.
-- T3 note: capacity and per-activity quota checks remain app-level today; this
-- RPC only enforces self/tenant scope, derived studio_id, pending status and
-- duplicate prevention.
CREATE OR REPLACE FUNCTION public.self_enroll(p_class_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_studio_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Guard: the class must exist; its studio is the source of truth
    SELECT c.studio_id INTO v_studio_id
      FROM public.classes c
     WHERE c.id = p_class_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La clase no existe';
    END IF;

    -- Guard: caller must hold a student membership in the class's studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members sm
        WHERE  sm.studio_id = v_studio_id
          AND  sm.user_id   = auth.uid()
          AND  sm.role      = 'student'
    ) THEN
        RAISE EXCEPTION 'Solo un alumno del estudio puede inscribirse en esta clase';
    END IF;

    -- Guard: duplicate enrollment for the same class and day
    IF EXISTS (
        SELECT 1
        FROM   public.enrollments e
        WHERE  e.student_id       = auth.uid()
          AND  e.class_id         = p_class_id
          AND  e.reservation_date = CURRENT_DATE
    ) THEN
        RAISE EXCEPTION 'Ya estás inscripto en esta clase para ese día.';
    END IF;

    BEGIN
        INSERT INTO public.enrollments (
            studio_id, student_id, class_id, reservation_date,
            attendance_status, plan_id
        ) VALUES (
            v_studio_id, auth.uid(), p_class_id, CURRENT_DATE,
            'pending', NULL
        );
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Ya estás inscripto en esta clase para ese día.';
    END;
END;
$$;

REVOKE ALL ON FUNCTION public.self_enroll(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.self_enroll(UUID) TO authenticated;

-- update_member_profile: admin-guarded profile edit. The target profile's
-- studio is resolved through its studio_members rows; the caller must hold an
-- admin membership in one of them. Only the whitelisted fields are writable and
-- NULL params leave the existing value untouched.
-- Known limitation (T3): email is intentionally NOT updatable here. It also
-- lives in auth.users, so changing profiles.email alone would desync Supabase
-- Auth. Admin email edits must go through an auth-level flow (deferred).
CREATE OR REPLACE FUNCTION public.update_member_profile(
    p_profile_id                UUID,
    p_full_name                 VARCHAR(150) DEFAULT NULL,
    p_phone                     VARCHAR(30)  DEFAULT NULL,
    p_promotion_discount_pct    INTEGER      DEFAULT NULL,
    p_promotion_expiration_date DATE         DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Guard: caller must be an admin of a studio the target profile belongs to
    -- (resolved via the target profile's studio_members rows)
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members target
        JOIN   public.studio_members me
          ON me.studio_id = target.studio_id
         AND me.user_id   = auth.uid()
         AND me.role      = 'admin'
        WHERE target.user_id = p_profile_id
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede editar perfiles de miembros';
    END IF;

    -- Only provided (non-NULL) fields are updated. email is excluded on purpose:
    -- see the known limitation note above.
    UPDATE public.profiles
       SET full_name                 = COALESCE(p_full_name, full_name),
           phone                     = COALESCE(p_phone, phone),
           promotion_discount_pct    = COALESCE(p_promotion_discount_pct, promotion_discount_pct),
           promotion_expiration_date = COALESCE(p_promotion_expiration_date, promotion_expiration_date)
     WHERE id = p_profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_member_profile(UUID, VARCHAR, VARCHAR, INTEGER, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_member_profile(UUID, VARCHAR, VARCHAR, INTEGER, DATE) TO authenticated;

-- save_student_onboarding_details: self-guarded mirror of
-- save_teacher_onboarding_details. Writes ONLY the caller's own student_details
-- row (profile_id = auth.uid()) in a studio derived server-side from
-- auth_studio_ids(); this keeps student onboarding working despite the
-- admin-only INSERT/UPDATE policies on student_details.
CREATE OR REPLACE FUNCTION public.save_student_onboarding_details(
    p_document_id                VARCHAR(50),
    p_birth_date                 DATE,
    p_age                        INTEGER,
    p_address                    VARCHAR(255),
    p_occupation                 VARCHAR(100),
    p_emergency_contact_name     VARCHAR(150),
    p_emergency_contact_phone    VARCHAR(30),
    p_chronic_diseases           VARCHAR(500),
    p_allergies                  VARCHAR(500),
    p_recent_injuries            VARCHAR(500),
    p_medications                VARCHAR(500),
    p_medical_certificate_url    VARCHAR(500),
    p_medical_certificate_status VARCHAR(20),
    p_currently_active           BOOLEAN,
    p_training_experience        VARCHAR(100),
    p_daily_work_activity        VARCHAR(100),
    p_main_objectives            VARCHAR(100)[],
    p_preferred_schedule         VARCHAR(50),
    p_agreed_to_data_protection  BOOLEAN,
    p_agreed_to_medical_exoneration BOOLEAN,
    p_agreed_to_facility_rules   BOOLEAN,
    p_agreed_to_image_rights     BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_studio_id UUID;
    v_studios   UUID[];
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    v_studios := ARRAY(SELECT public.auth_studio_ids());

    -- Guard: the caller must belong to at least one studio
    IF COALESCE(array_length(v_studios, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Access denied: user does not belong to any studio';
    END IF;

    -- Prefer the studio where the caller holds a student membership; fall back
    -- to their only studio when the student membership has not been created yet.
    SELECT sm.studio_id INTO v_studio_id
      FROM public.studio_members sm
     WHERE sm.user_id   = auth.uid()
       AND sm.studio_id = ANY(v_studios)
       AND sm.role      = 'student'
     ORDER BY sm.created_at
     LIMIT 1;

    IF v_studio_id IS NULL THEN
        v_studio_id := v_studios[1];
    END IF;

    INSERT INTO public.student_details (
        profile_id,
        studio_id,
        document_id,
        birth_date,
        age,
        address,
        occupation,
        emergency_contact_name,
        emergency_contact_phone,
        chronic_diseases,
        allergies,
        recent_injuries,
        medications,
        medical_certificate_url,
        medical_certificate_status,
        currently_active,
        training_experience,
        daily_work_activity,
        main_objectives,
        preferred_schedule,
        agreed_to_data_protection,
        agreed_to_medical_exoneration,
        agreed_to_facility_rules,
        agreed_to_image_rights
    )
    VALUES (
        auth.uid(),
        v_studio_id,
        p_document_id,
        p_birth_date,
        p_age,
        p_address,
        p_occupation,
        p_emergency_contact_name,
        p_emergency_contact_phone,
        p_chronic_diseases,
        p_allergies,
        p_recent_injuries,
        p_medications,
        p_medical_certificate_url,
        p_medical_certificate_status,
        p_currently_active,
        p_training_experience,
        p_daily_work_activity,
        COALESCE(p_main_objectives, '{}'::VARCHAR[]),
        p_preferred_schedule,
        p_agreed_to_data_protection,
        p_agreed_to_medical_exoneration,
        p_agreed_to_facility_rules,
        p_agreed_to_image_rights
    )
    ON CONFLICT (profile_id) DO UPDATE
       SET studio_id                    = EXCLUDED.studio_id,
           document_id                  = EXCLUDED.document_id,
           birth_date                   = EXCLUDED.birth_date,
           age                          = EXCLUDED.age,
           address                      = EXCLUDED.address,
           occupation                   = EXCLUDED.occupation,
           emergency_contact_name       = EXCLUDED.emergency_contact_name,
           emergency_contact_phone      = EXCLUDED.emergency_contact_phone,
           chronic_diseases             = EXCLUDED.chronic_diseases,
           allergies                    = EXCLUDED.allergies,
           recent_injuries              = EXCLUDED.recent_injuries,
           medications                  = EXCLUDED.medications,
           medical_certificate_url      = EXCLUDED.medical_certificate_url,
           medical_certificate_status   = EXCLUDED.medical_certificate_status,
           currently_active             = EXCLUDED.currently_active,
           training_experience          = EXCLUDED.training_experience,
           daily_work_activity          = EXCLUDED.daily_work_activity,
           main_objectives              = EXCLUDED.main_objectives,
           preferred_schedule           = EXCLUDED.preferred_schedule,
           agreed_to_data_protection    = EXCLUDED.agreed_to_data_protection,
           agreed_to_medical_exoneration = EXCLUDED.agreed_to_medical_exoneration,
           agreed_to_facility_rules     = EXCLUDED.agreed_to_facility_rules,
           agreed_to_image_rights       = EXCLUDED.agreed_to_image_rights,
           updated_at                   = now();

    UPDATE public.profiles
       SET has_completed_onboarding = true
     WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.save_student_onboarding_details(VARCHAR, DATE, INTEGER, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, VARCHAR, VARCHAR, VARCHAR[], VARCHAR, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_student_onboarding_details(VARCHAR, DATE, INTEGER, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, VARCHAR, VARCHAR, VARCHAR[], VARCHAR, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;

-- Legacy RPC grant hygiene: these predate migration 010 and carried the
-- default PUBLIC EXECUTE. They are called by authenticated users only.
REVOKE ALL ON FUNCTION public.save_teacher_onboarding_details(VARCHAR, DATE, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_teacher_onboarding_details(VARCHAR, DATE, UUID[]) TO authenticated;
REVOKE ALL ON FUNCTION public.unlink_studio_member(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlink_studio_member(UUID, UUID) TO authenticated;

-- ==========================================
-- SECTION 9 — Defense in depth: revoke anon EXECUTE
-- ==========================================
-- Supabase default privileges grant EXECUTE on new functions to anon. The
-- functions are already revoked from PUBLIC and granted to authenticated only;
-- this explicit revoke keeps anon out even if default privileges change.
-- Guarded on role existence so the file also runs on plain PostgreSQL.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION public.link_self_as_teacher(UUID) FROM anon;
        REVOKE ALL ON FUNCTION public.create_member_invitation(TEXT, TEXT, UUID) FROM anon;
        REVOKE ALL ON FUNCTION public.complete_onboarding() FROM anon;
        REVOKE ALL ON FUNCTION public.get_financial_balance(INT, INT, UUID) FROM anon;
        REVOKE ALL ON FUNCTION public.record_payment(UUID, UUID, UUID, NUMERIC, DATE, VARCHAR, VARCHAR, NUMERIC, NUMERIC, NUMERIC, BOOLEAN, BOOLEAN, BOOLEAN, UUID, DATE) FROM anon;
        REVOKE ALL ON FUNCTION public.assign_student_plan(UUID, UUID, UUID) FROM anon;
        REVOKE ALL ON FUNCTION public.mark_attendance(UUID, TEXT) FROM anon;
        REVOKE ALL ON FUNCTION public.update_member_profile(UUID, VARCHAR, VARCHAR, INTEGER, DATE) FROM anon;
        REVOKE ALL ON FUNCTION public.save_student_onboarding_details(VARCHAR, DATE, INTEGER, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, VARCHAR, VARCHAR, VARCHAR[], VARCHAR, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) FROM anon;
        REVOKE ALL ON FUNCTION public.self_enroll(UUID) FROM anon;
        REVOKE ALL ON FUNCTION public.save_teacher_onboarding_details(VARCHAR, DATE, UUID[]) FROM anon;
        REVOKE ALL ON FUNCTION public.unlink_studio_member(UUID, UUID) FROM anon;
        -- auth_studio_ids stays executable by authenticated (RLS policies call
        -- it in the caller's context); only anon is revoked.
        REVOKE ALL ON FUNCTION public.auth_studio_ids() FROM anon;
    END IF;
END $$;

COMMIT;

-- ==========================================
-- END OF MIGRATION 010
-- ==========================================
-- Summary of changes:
--   1. New table public.studio_invitations (RLS: admin-only SELECT/INSERT/DELETE)
--      + unique partial index on (lower(email), studio_id) WHERE consumed_at IS NULL.
--   2. handle_new_user rewritten: invitation-only role/studio resolution,
--      metadata role/studio_id ignored, invitation consumed atomically,
--      signup rejected without a pending invitation.
--   3. Dropped policy studio_members_insert_self (client INSERT denied).
--   4. New RPC link_self_as_teacher(p_studio_id) — admin-guarded, replaces the
--      revoked client insert for the owner "add me as teacher" flow.
--   5. New RPC create_member_invitation(p_email, p_role, p_studio_id) — admin-guarded.
--   6. profiles: REVOKE UPDATE FROM authenticated; GRANT UPDATE (full_name, phone);
--      profiles_update_own gains WITH CHECK; new complete_onboarding() RPC.
--   7. Role-scoped RLS on plans, classes, enrollments, payments, commissions,
--      plan_activities, specialties, plan_changes, student_details and
--      teacher_details (writes admin-only, tenant scope kept, self-scoped reads
--      on payments/commissions/student_details/teacher_details).
--   8. Admin-of-studio guard + REVOKE/GRANT on record_payment,
--      assign_student_plan and get_financial_balance.
--   9. anon EXECUTE revoked on all new/replaced RPCs (plus auth_studio_ids).
--  10. Student self-booking: self_enroll(p_class_id) RPC (derived studio_id,
--      forced 'pending', NULL plan_id, duplicate guard) replaces the
--      enrollments_self_insert policy; enrollments_self_delete stays.
--  11. New RPCs: mark_attendance (admin of studio OR class teacher),
--      update_member_profile (admin of target's studio; email excluded as a
--      documented T3 limitation) and save_student_onboarding_details
--      (self-guarded mirror of save_teacher_onboarding_details).
-- ==========================================
