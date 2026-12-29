-- ==========================================
-- VERSATILE - ESQUEMA DE BASE DE DATOS
-- Multi-Tenant Foundation (Phase 1)
-- ==========================================

-- Enable UUID extension if not present
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- 1. DROP EXISTING TABLES (correct dependency order)
-- ==========================================
DROP TABLE IF EXISTS public.commissions CASCADE;
DROP TABLE IF EXISTS public.attendance CASCADE;
DROP TABLE IF EXISTS public.enrollments CASCADE;
DROP TABLE IF EXISTS public.payments CASCADE;
DROP TABLE IF EXISTS public.classes CASCADE;
DROP TABLE IF EXISTS public.plan_changes CASCADE;
DROP TABLE IF EXISTS public.plan_activities CASCADE;
DROP TABLE IF EXISTS public.teacher_details CASCADE;
DROP TABLE IF EXISTS public.specialties CASCADE;
DROP TABLE IF EXISTS public.student_details CASCADE;
-- studio_invitations references studios, so it must be dropped before them
DROP TABLE IF EXISTS public.studio_invitations CASCADE;
-- studio_members must be dropped before profiles (FK: studio_members.user_id -> profiles.id)
DROP TABLE IF EXISTS public.studio_members CASCADE;
-- studios must be dropped before profiles dependencies are removed
DROP TABLE IF EXISTS public.studios CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;
DROP TABLE IF EXISTS public.plans CASCADE;
DROP TABLE IF EXISTS public.push_subscriptions CASCADE;
DROP TABLE IF EXISTS public.notifications CASCADE;
DROP TYPE IF EXISTS public.notification_type CASCADE;

-- ==========================================
-- 2. STUDIOS TABLE (tenant entity)
-- ==========================================
CREATE TABLE public.studios (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(150) NOT NULL,
    slug        VARCHAR(100) NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 3. PLANS TABLE
-- ==========================================
CREATE TABLE public.plans (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id        UUID         NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    name             VARCHAR(100) NOT NULL,          -- e.g. "Basico", "Intermedio A", "Premium"
    price            NUMERIC(10, 2) NOT NULL,        -- Monthly plan price
    classes_per_week INTEGER      NOT NULL,          -- Total weekly class quota
    is_active        BOOLEAN      DEFAULT true,      -- Whether the plan is available for sale
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 4. PLAN ACTIVITIES TABLE (plan composition)
-- ==========================================
-- Models combinations like "2 Stretching + 1 Pilates"
CREATE TABLE public.plan_activities (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id        UUID         NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    plan_id          UUID         NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
    activity_name    VARCHAR(100) NOT NULL,          -- Activity name (e.g. "Stretching", "Pilates")
    classes_per_week INTEGER      NOT NULL,          -- Classes assigned for this specific activity
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 5. USER PROFILES TABLE
-- ==========================================
CREATE TABLE public.profiles (
    id                         UUID    PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
    full_name                  VARCHAR(150),
    -- role is nullable during transition; studio_members.role is the source of truth
    role                       VARCHAR(20) CHECK (role IN ('admin', 'teacher', 'student')) DEFAULT NULL,
    email                      VARCHAR(255),         -- Synced from Auth
    phone                      VARCHAR(30),          -- Contact / WhatsApp
    studio_id                  UUID         NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,

    -- Active subscription control for students
    plan_id                    UUID         REFERENCES public.plans(id) ON DELETE SET NULL,
    plan_expiration_date       DATE,

    -- Temporary promotions with dynamic duration
    promotion_discount_pct     INTEGER      DEFAULT 0,      -- Discount % (e.g. 50 for 2x1)
    promotion_expiration_date  DATE,                        -- Promotion eligibility deadline

    -- Mandatory onboarding flow
    has_completed_onboarding   BOOLEAN      DEFAULT false,

    created_at                 TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 6. STUDIO MEMBERS TABLE (user-to-tenant mapping)
-- ==========================================
CREATE TABLE public.studio_members (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id  UUID        NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    user_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role       VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE (studio_id, user_id, role)
);

-- Index to speed up the auth_studio_ids() lookup (critical for RLS performance)
CREATE INDEX idx_studio_members_user ON public.studio_members(user_id);

-- ==========================================
-- 6b. STUDIO INVITATIONS TABLE (migration 010)
-- ==========================================
-- Invitations are the ONLY way to obtain a role. handle_new_user consumes a
-- pending row to resolve role + studio_id server-side; the client can never
-- pick either of them at signup.
CREATE TABLE public.studio_invitations (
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
CREATE UNIQUE INDEX idx_studio_invitations_unique_unconsumed
    ON public.studio_invitations (lower(email), studio_id)
    WHERE consumed_at IS NULL;

-- Supports admin listings and the consume path by studio.
CREATE INDEX idx_studio_invitations_studio
    ON public.studio_invitations (studio_id);

-- ==========================================
-- 7. STUDENT DETAILS TABLE
-- ==========================================
-- Stores medical, personal, and lifestyle data collected during Onboarding
CREATE TABLE public.student_details (
    profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    studio_id  UUID NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,

    -- Step 1: Personal Data
    document_id              VARCHAR(50),
    birth_date               DATE,
    age                      INTEGER,
    address                  VARCHAR(255),
    occupation               VARCHAR(100),
    emergency_contact_name   VARCHAR(150),
    emergency_contact_phone  VARCHAR(30),

    -- Step 2: Medical and Health History
    chronic_diseases          VARCHAR(500),
    allergies                 VARCHAR(500),
    recent_injuries           VARCHAR(500),
    medications               VARCHAR(500),
    medical_certificate_url   VARCHAR(500),
    medical_certificate_status VARCHAR(20) CHECK (medical_certificate_status IN ('pending', 'approved', 'rejected', 'expired')) DEFAULT 'pending',
    medical_certificate_expiration DATE,

    -- Step 3: Lifestyle and Physical Activity
    currently_active      BOOLEAN,
    training_experience   VARCHAR(100),
    daily_work_activity   VARCHAR(100),

    -- Step 4: Goals and Preferences
    main_objectives   VARCHAR(100)[],  -- Array of objectives (Hypertrophy, Tone, etc.)
    preferred_schedule VARCHAR(50),

    -- Step 5: Terms, Conditions, and Legal Consent
    agreed_to_data_protection    BOOLEAN DEFAULT false,
    agreed_to_medical_exoneration BOOLEAN DEFAULT false,
    agreed_to_facility_rules     BOOLEAN DEFAULT false,
    agreed_to_image_rights       BOOLEAN DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 8. SPECIALTIES TABLE
-- ==========================================
-- Discipline types taught at the studio — scoped per studio
CREATE TABLE public.specialties (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id  UUID         NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    name       VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now()),
    -- Uniqueness is studio-scoped: two studios can both have "Yoga"
    UNIQUE (studio_id, name)
);

-- NOTE: No default seed for specialties here — they require a studio_id.
-- Seed data should be inserted after a studio is created via migration or setup script.

-- ==========================================
-- 9. TEACHER DETAILS TABLE
-- ==========================================
CREATE TABLE public.teacher_details (
    profile_id  UUID         PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    studio_id   UUID         NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    address     VARCHAR(255),
    birth_date  DATE,
    specialties UUID[]       DEFAULT '{}',  -- Array of IDs from the specialties table
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 10. CLASSES TABLE
-- ==========================================
CREATE TABLE public.classes (
    id                     UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id              UUID           NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    activity_name          VARCHAR(100)   NOT NULL,        -- Activity/class name (e.g. "Stretching")
    teacher_id             UUID           REFERENCES public.profiles(id) ON DELETE SET NULL,
    day_of_week            INTEGER        CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Sunday, 1=Monday, etc.
    start_time             TIME           NOT NULL,
    end_time               TIME           NOT NULL,
    capacity               INTEGER        DEFAULT 15,
    base_price             NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    teacher_commission_pct NUMERIC(5, 2)  DEFAULT 50.00,   -- Teacher commission percentage
    is_active              BOOLEAN        DEFAULT true,
    created_at             TIMESTAMPTZ    NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 11. ENROLLMENTS TABLE
-- ==========================================
CREATE TABLE public.enrollments (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id         UUID        NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    student_id        UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    class_id          UUID        NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    reservation_date  DATE        NOT NULL DEFAULT CURRENT_DATE,
    attendance_status VARCHAR(20) CHECK (attendance_status IN ('pending', 'attended', 'absent', 'cancelled')) DEFAULT 'pending',
    plan_id           UUID        REFERENCES public.plans(id) ON DELETE SET NULL,  -- Migration 003: active plan for per-activity quota enforcement
    -- Migration 011: drop-in (clase suelta) payment state + cancellation audit.
    -- NULL payment_status = plan-based reservation; 'pending' = drop-in awaiting
    -- in-person payment; 'paid' = drop-in collected by the admin.
    payment_status    VARCHAR(20) CHECK (payment_status IN ('pending', 'paid')) DEFAULT NULL,
    cancelled_at      TIMESTAMPTZ,                     -- Migration 011: logical cancellation keeps the row
    cancelled_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Migration 011: one ACTIVE row per (student, class, date); cancelled rows are
-- kept as history and do not block re-booking (partial unique index, same
-- pattern as idx_studio_invitations_unique_unconsumed).
CREATE UNIQUE INDEX IF NOT EXISTS idx_enrollments_active_unique
    ON public.enrollments (student_id, class_id, reservation_date)
    WHERE attendance_status <> 'cancelled';

-- Migration 011: self-cancellation is logical (self_cancel_enrollment RPC);
-- the physical-DELETE self policy is dropped so students can never destroy
-- the attendance/cancellation history (or the payment link) directly.
DROP POLICY IF EXISTS enrollments_self_delete ON public.enrollments;

-- Migration 003: quota queries filter by student + date
CREATE INDEX IF NOT EXISTS idx_enrollments_student_date
    ON public.enrollments (student_id, reservation_date);

-- ==========================================
-- 12. PAYMENTS TABLE
-- ==========================================
CREATE TABLE public.payments (
    id               UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id        UUID           NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    student_id       UUID           NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    plan_id          UUID           REFERENCES public.plans(id) ON DELETE SET NULL,  -- Link to original plan
    enrollment_id    UUID           REFERENCES public.enrollments(id) ON DELETE SET NULL,  -- Migration 011: drop-in payments link their reservation

    amount           NUMERIC(10, 2) NOT NULL,             -- Final charged amount (what actually enters the studio)
    payment_date     DATE           NOT NULL DEFAULT CURRENT_DATE,
    expiration_date  DATE,                                -- Migration 011: nullable — a drop-in payment has no plan period
    plan_details     VARCHAR(255),                        -- Readable historical copy (e.g. "Premium - $80000")

    -- Financial audit fields
    payment_method     VARCHAR(20)    CHECK (payment_method IN ('efectivo', 'transferencia')) DEFAULT 'transferencia',
    original_amount    NUMERIC(10, 2) NOT NULL,           -- Base price of the original plan
    discount_applied   NUMERIC(10, 2) DEFAULT 0.00,       -- Total pesos discounted (cash or promo)
    surcharge_applied  NUMERIC(10, 2) DEFAULT 0.00,       -- Total pesos added for late-payment surcharge
    late_payment       BOOLEAN        DEFAULT false,      -- Paid after the 10th of the month?
    late_fee_applied   BOOLEAN        DEFAULT false,      -- Was the 20% surcharge applied?

    -- Migration 002: tracks whether this is the student's first payment,
    -- used to trigger mid-month proration.
    is_first_payment   BOOLEAN        NOT NULL DEFAULT false,

    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 13. COMMISSIONS TABLE
-- ==========================================
CREATE TABLE public.commissions (
    id            UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    studio_id     UUID           NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
    teacher_id    UUID           NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    class_id      UUID           NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    enrollment_id UUID           REFERENCES public.enrollments(id) ON DELETE CASCADE,
    amount_earned NUMERIC(10, 2) NOT NULL,
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==========================================
-- 13b. PLAN CHANGES TABLE (migration 003)
-- ==========================================
-- Audit trail of every plan change; changed_by/payment_id keep the financial
-- and operational provenance of each switch.
CREATE TABLE public.plan_changes (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id  UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    old_plan_id UUID        REFERENCES public.plans(id) ON DELETE SET NULL,
    new_plan_id UUID        NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    changed_by  UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    payment_id  UUID        REFERENCES public.payments(id) ON DELETE SET NULL
);

-- ==========================================
-- 14. TRIGGERS AND AUTOMATIC FUNCTIONS
-- ==========================================

-- A. updated_at trigger function (reusable)
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_plans_updated_at
    BEFORE UPDATE ON public.plans
    FOR EACH ROW
    EXECUTE PROCEDURE public.update_updated_at_column();

-- B. Auto-create profile + studio membership on Auth signup (migration 010)
--    Invitation-only: role and studio_id are resolved ONLY from a pending
--    public.studio_invitations row matching the signup email. The metadata
--    fields raw_user_meta_data.role and .studio_id are ignored entirely; only
--    full_name and phone are still read from it.
--    No valid invitation => the trigger raises, aborting the auth.users insert,
--    so the signup is rejected by construction.
--    The invitation is marked consumed in the same transaction as the profile
--    creation: either both happen or neither does.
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

    -- Create the public profile (role kept for backward-compat during transition)
    INSERT INTO public.profiles (id, full_name, role, email, phone, studio_id)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        v_role,
        NEW.email,
        NEW.raw_user_meta_data->>'phone',
        v_studio_id
    );

    -- Create studio membership
    INSERT INTO public.studio_members (studio_id, user_id, role)
    VALUES (v_studio_id, NEW.id, v_role)
    ON CONFLICT (studio_id, user_id, role) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- ==========================================
-- 15. RLS HELPER FUNCTION
-- ==========================================
-- Returns the set of studio IDs the current user belongs to.
-- STABLE + SECURITY DEFINER so it is evaluated once per statement and
-- bypasses RLS on studio_members itself.
CREATE OR REPLACE FUNCTION public.auth_studio_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT studio_id
    FROM   public.studio_members
    WHERE  user_id = auth.uid();
$$;

-- ==========================================
-- 15. NOTIFICATIONS — Push & In-App Notification System
-- ==========================================
CREATE TYPE public.notification_type AS ENUM (
    'daily_summary',
    'pre_class_reminder',
    'plan_expiration'
);

CREATE TABLE public.notifications (
    id            UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID              NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type          notification_type NOT NULL,
    title         VARCHAR(200)      NOT NULL,
    body          TEXT              NOT NULL,
    reference_id  UUID,
    sent_at       TIMESTAMPTZ       NOT NULL DEFAULT timezone('utc'::text, now()),
    read_at       TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_notifications_unique
    ON public.notifications (user_id, type, reference_id)
    WHERE reference_id IS NOT NULL;

CREATE INDEX idx_notifications_user_unread
    ON public.notifications (user_id, read_at DESC)
    WHERE read_at IS NULL;

CREATE INDEX idx_notifications_user_sent
    ON public.notifications (user_id, sent_at DESC);

CREATE TABLE public.push_subscriptions (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID         NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    endpoint    TEXT         NOT NULL UNIQUE,
    p256dh_key  TEXT         NOT NULL,
    auth_key    TEXT         NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_push_subscriptions_user
    ON public.push_subscriptions (user_id);

-- ==========================================
-- 16. ROW LEVEL SECURITY
-- ==========================================

-- studios: members can read their own studio; only admin can update
ALTER TABLE public.studios ENABLE ROW LEVEL SECURITY;

CREATE POLICY studios_select ON public.studios
    FOR SELECT TO authenticated
    USING (id = ANY(SELECT public.auth_studio_ids()));

CREATE POLICY studios_update ON public.studios
    FOR UPDATE TO authenticated
    USING (
        id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members
            WHERE studio_id = studios.id
              AND user_id   = auth.uid()
              AND role      = 'admin'
        )
    );

-- studio_members: members can read memberships of their studio
ALTER TABLE public.studio_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY studio_members_select ON public.studio_members
    FOR SELECT TO authenticated
    USING (studio_id = ANY(SELECT public.auth_studio_ids()));

-- migration 010: the client INSERT path was revoked (policy dropped). With RLS
-- enabled and no INSERT policy, authenticated client inserts are denied. The
-- only remaining write paths are SECURITY DEFINER functions (handle_new_user,
-- link_self_as_teacher) and service_role.

-- studio_invitations (migration 010): admins of the studio can read, create and
-- delete invitations of their own studio. No other access, no UPDATE policy
-- (consumption only happens inside SECURITY DEFINER functions).
ALTER TABLE public.studio_invitations ENABLE ROW LEVEL SECURITY;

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

-- profiles: members can read profiles of anyone in their studio
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select ON public.profiles
    FOR SELECT TO authenticated
    USING (
        id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    );

-- migration 010: column grants are the real guard. authenticated can only
-- UPDATE full_name and phone on profiles; role, studio_id, plan_id,
-- plan_expiration_date, promotion_* and has_completed_onboarding become
-- client-immutable and change only through SECURITY DEFINER RPCs.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;

CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update_admin ON public.profiles
    FOR UPDATE TO authenticated
    USING (
        studio_id = ANY(SELECT public.auth_studio_ids())
        AND EXISTS (
            SELECT 1 FROM public.studio_members
            WHERE studio_id = profiles.studio_id
              AND user_id = auth.uid()
              AND role = 'admin'
        )
    );

-- plans
-- migration 010: SELECT stays member-wide; writes become admin-of-studio only.
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY plans_tenant_select ON public.plans
    FOR SELECT TO authenticated
    USING (studio_id = ANY(SELECT public.auth_studio_ids()));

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

-- plan_activities
-- migration 010: SELECT stays member-wide; writes become admin-of-studio only.
ALTER TABLE public.plan_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY plan_activities_tenant_select ON public.plan_activities
    FOR SELECT TO authenticated
    USING (studio_id = ANY(SELECT public.auth_studio_ids()));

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

-- specialties
-- migration 010: SELECT stays member-wide; writes become admin-of-studio only.
ALTER TABLE public.specialties ENABLE ROW LEVEL SECURITY;

CREATE POLICY specialties_tenant_select ON public.specialties
    FOR SELECT TO authenticated
    USING (studio_id = ANY(SELECT public.auth_studio_ids()));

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

-- student_details: access via JOIN to profiles -> studio_members
-- migration 010: SELECT is admin/teacher of the studio OR own row (student
-- self-scope); INSERT/UPDATE are admin-of-studio only. Tenant scope is kept.
ALTER TABLE public.student_details ENABLE ROW LEVEL SECURITY;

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

-- teacher_details: access via JOIN to profiles -> studio_members
-- migration 010: SELECT is admin/teacher of the studio OR own row (teacher
-- self-scope); INSERT/UPDATE are admin-of-studio only. Tenant scope is kept.
ALTER TABLE public.teacher_details ENABLE ROW LEVEL SECURITY;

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

-- classes
-- migration 010: SELECT stays member-wide; writes become admin-of-studio only.
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;

CREATE POLICY classes_tenant_select ON public.classes
    FOR SELECT TO authenticated
    USING (studio_id = ANY(SELECT public.auth_studio_ids()));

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

-- enrollments
-- migration 010: SELECT stays member-wide; writes become admin-of-studio only.
-- Students additionally may self-book (self INSERT/DELETE of own rows within
-- their own studio); admin keeps full INSERT/UPDATE/DELETE control.
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY enrollments_tenant_select ON public.enrollments
    FOR SELECT TO authenticated
    USING (studio_id = ANY(SELECT public.auth_studio_ids()));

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
-- (migration 010, section 17), which derives studio_id from the class, forces
-- attendance_status = 'pending' and plan_id = NULL, and rejects duplicates.
-- Migration 011: self-cancellation is logical through the SECURITY DEFINER RPC
-- self_cancel_enrollment(p_enrollment_id) — it keeps the row (cancelled) so the
-- teacher can list who dropped. The physical-DELETE self policy was DROPPED:
-- students can never destroy attendance/cancellation history directly.
-- Admin policies above remain in force (admin keeps full control, e.g. freeing
-- the spot of an absent student).

-- payments
-- migration 010: SELECT is admin/teacher of the studio OR own rows (student
-- self-scope); writes become admin-of-studio only. Tenant scope is kept.
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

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

-- commissions
-- migration 010: SELECT is admin of the studio (studio-wide) OR own rows
-- (teacher self-scope); writes become admin-of-studio only.
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;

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

-- plan_changes (migration 003): visible to members of any studio the viewer
-- belongs to, resolved through the profile's memberships.
-- migration 010: writes become admin-of-studio only, scoped through the target
-- profile's membership to the studio where the caller holds admin. Normal
-- writes go through the admin-guarded SECURITY DEFINER RPCs (record_payment,
-- assign_student_plan), which bypass RLS.
ALTER TABLE public.plan_changes ENABLE ROW LEVEL SECURITY;

CREATE POLICY plan_changes_tenant_select ON public.plan_changes
    FOR SELECT TO authenticated
    USING (
        profile_id IN (
            SELECT sm.user_id
            FROM   public.studio_members sm
            WHERE  sm.studio_id = ANY(SELECT public.auth_studio_ids())
        )
    );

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

-- notifications (user-scoped, not studio-scoped — each user sees their own)
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY notifications_select_own ON public.notifications
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY notifications_insert_own ON public.notifications
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_update_own ON public.notifications
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid());

-- push_subscriptions (user-scoped)
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY push_subscriptions_select_own ON public.push_subscriptions
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY push_subscriptions_insert_own ON public.push_subscriptions
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY push_subscriptions_delete_own ON public.push_subscriptions
    FOR DELETE TO authenticated
    USING (user_id = auth.uid());

-- ==========================================
-- 17. RPC FUNCTIONS
-- ==========================================

-- get_financial_balance: now studio-scoped
-- Validates p_studio_id is one the caller belongs to (security boundary).
-- migration 010: also requires an admin membership in p_studio_id.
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

-- unlink_studio_member: studio-scoped member unlinking (atomic)
-- Unassigns the classes taught inside the studio and removes the memberships in a
-- single transaction. Validates p_studio_id is one the caller belongs to, that the
-- caller is an admin of it, and that the last admin is never unlinked.
CREATE OR REPLACE FUNCTION public.unlink_studio_member(
    p_studio_id UUID,
    p_user_id   UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_admin        BOOLEAN;
    v_target_is_admin BOOLEAN;
    v_admin_count     INTEGER;
    v_removed         INTEGER;
BEGIN
    -- Serialize membership changes for this (studio, user) pair: races
    -- between add_member_role, remove_member_role and unlink_studio_member
    -- could re-grant roles to a just-unlinked user.
    PERFORM pg_advisory_xact_lock(hashtextextended('studio-member:' || p_studio_id::text || ':' || p_user_id::text, 0));
    -- Guard: caller must belong to the requested studio
    IF p_studio_id NOT IN (SELECT public.auth_studio_ids()) THEN
        RAISE EXCEPTION 'Access denied: studio not accessible to current user';
    END IF;

    -- Guard: caller must hold an admin membership in that studio
    SELECT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) INTO v_is_admin;

    IF NOT v_is_admin THEN
        RAISE EXCEPTION 'Access denied: only a studio admin can unlink members';
    END IF;

    -- Guard: target user must currently belong to that studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members t
        WHERE  t.studio_id = p_studio_id
          AND  t.user_id   = p_user_id
    ) THEN
        RAISE EXCEPTION 'User % is not a member of this studio', p_user_id;
    END IF;

    -- Guard: the last admin of a studio can never be unlinked
    SELECT EXISTS (
        SELECT 1
        FROM   public.studio_members t
        WHERE  t.studio_id = p_studio_id
          AND  t.user_id   = p_user_id
          AND  t.role      = 'admin'
    ) INTO v_target_is_admin;

    IF v_target_is_admin THEN
        SELECT COUNT(*) INTO v_admin_count
        FROM   public.studio_members
        WHERE  studio_id = p_studio_id
          AND  role      = 'admin';

        IF v_admin_count <= 1 THEN
            RAISE EXCEPTION 'Cannot unlink the last admin of the studio';
        END IF;
    END IF;

    -- Unassign the classes taught by this member inside this studio
    UPDATE public.classes
       SET teacher_id = NULL
     WHERE studio_id  = p_studio_id
       AND teacher_id = p_user_id;

    -- Remove every membership of that user in that studio
    DELETE FROM public.studio_members
     WHERE studio_id = p_studio_id
       AND user_id   = p_user_id;

    GET DIAGNOSTICS v_removed = ROW_COUNT;

    RETURN v_removed;
END;
$$;

-- Legacy RPC grant hygiene: called by authenticated users only.
REVOKE ALL ON FUNCTION public.unlink_studio_member(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlink_studio_member(UUID, UUID) TO authenticated;

-- add_member_role / remove_member_role (migration 012): admin-guarded per-role
-- membership management. add inserts a teacher/student membership; remove
-- deletes ONLY that role's row (unassigning classes on teacher removal) and
-- refuses to leave a member without any role. The admin role is SQL-only.
CREATE OR REPLACE FUNCTION public.add_member_role(
    p_studio_id UUID,
    p_user_id   UUID,
    p_role      VARCHAR
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$

BEGIN
    -- Serialize membership changes for this (studio, user) pair: races
    -- between add_member_role, remove_member_role and unlink_studio_member
    -- could re-grant roles to a just-unlinked user.
    PERFORM pg_advisory_xact_lock(hashtextextended('studio-member:' || p_studio_id::text || ':' || p_user_id::text, 0));
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Guard: caller must hold an admin membership in that studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede gestionar los roles de sus miembros';
    END IF;

    -- Guard: only teacher/student are manageable; admin is never grantable here
    IF p_role IS NULL OR p_role NOT IN ('teacher', 'student') THEN
        RAISE EXCEPTION 'Rol inválido: solo se pueden gestionar los roles teacher y student';
    END IF;

    -- Guard: the target user must currently belong to the studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members t
        WHERE  t.studio_id = p_studio_id
          AND  t.user_id   = p_user_id
    ) THEN
        RAISE EXCEPTION 'El usuario no es miembro de este estudio';
    END IF;

    -- UNIQUE (studio_id, user_id, role): translate the conflict into a
    -- friendly Spanish message instead of leaking a raw constraint error.
    BEGIN
        INSERT INTO public.studio_members (studio_id, user_id, role)
        VALUES (p_studio_id, p_user_id, p_role);
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'El miembro ya tiene ese rol en el estudio';
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_member_role(
    p_studio_id UUID,
    p_user_id   UUID,
    p_role      VARCHAR
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_membership_count INTEGER;

BEGIN
    -- Serialize membership changes for this (studio, user) pair: races
    -- between add_member_role, remove_member_role and unlink_studio_member
    -- could re-grant roles to a just-unlinked user.
    PERFORM pg_advisory_xact_lock(hashtextextended('studio-member:' || p_studio_id::text || ':' || p_user_id::text, 0));
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied: sesión no válida';
    END IF;

    -- Guard: caller must hold an admin membership in that studio
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members me
        WHERE  me.studio_id = p_studio_id
          AND  me.user_id   = auth.uid()
          AND  me.role      = 'admin'
    ) THEN
        RAISE EXCEPTION 'Solo un administrador del estudio puede gestionar los roles de sus miembros';
    END IF;

    -- Defense in depth: the admin role is never removable through this RPC
    IF p_role = 'admin' THEN
        RAISE EXCEPTION 'El rol de administrador no se puede quitar desde esta operación';
    END IF;

    IF p_role IS NULL OR p_role NOT IN ('teacher', 'student') THEN
        RAISE EXCEPTION 'Rol inválido: solo se pueden gestionar los roles teacher y student';
    END IF;

    -- Serialize concurrent removals for this member so the last-role
    -- invariant cannot be raced by two admins.
    PERFORM 1
      FROM public.studio_members sm
     WHERE sm.studio_id = p_studio_id
       AND sm.user_id   = p_user_id
       FOR UPDATE;

    -- Guard: the membership row to delete must exist
    IF NOT EXISTS (
        SELECT 1
        FROM   public.studio_members sm
        WHERE  sm.studio_id = p_studio_id
          AND  sm.user_id   = p_user_id
          AND  sm.role      = p_role
    ) THEN
        RAISE EXCEPTION 'El miembro no tiene ese rol en el estudio';
    END IF;

    -- Guard: a member can never be left without roles. Full unlink stays the
    -- existing unlink_studio_member path.
    SELECT COUNT(*) INTO v_membership_count
      FROM public.studio_members sm
     WHERE sm.studio_id = p_studio_id
       AND sm.user_id   = p_user_id;

    IF v_membership_count <= 1 THEN
        RAISE EXCEPTION 'El miembro no puede quedar sin roles en el estudio; para quitarlo por completo usá la desvinculación';
    END IF;

    -- Removing the teacher role unassigns the classes taught in this studio
    -- (same behavior as unlink_studio_member).
    IF p_role = 'teacher' THEN
        UPDATE public.classes
           SET teacher_id = NULL
         WHERE studio_id  = p_studio_id
           AND teacher_id = p_user_id;
    END IF;

    -- Delete ONLY this role's membership row; other roles stay intact.
    DELETE FROM public.studio_members
     WHERE studio_id = p_studio_id
       AND user_id   = p_user_id
       AND role      = p_role;
END;
$$;

REVOKE ALL ON FUNCTION public.add_member_role(UUID, UUID, VARCHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_member_role(UUID, UUID, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_member_role(UUID, UUID, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_member_role(UUID, UUID, VARCHAR) TO authenticated;

-- save_teacher_onboarding_details: server-derived studio_id for teacher onboarding
-- Derives studio_id from auth_studio_ids() instead of trusting the client store,
-- and upserts so a retried submit never hits a duplicate primary key.
CREATE OR REPLACE FUNCTION public.save_teacher_onboarding_details(
    p_address     VARCHAR(255),
    p_birth_date  DATE,
    p_specialties UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_studio_id UUID;
    v_studios   UUID[];
BEGIN
    v_studios := ARRAY(SELECT public.auth_studio_ids());

    -- Guard: the caller must belong to at least one studio
    IF COALESCE(array_length(v_studios, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Access denied: user does not belong to any studio';
    END IF;

    -- Prefer the studio where the caller holds a teacher membership; fall back to
    -- their only studio when the teacher membership has not been created yet.
    SELECT sm.studio_id INTO v_studio_id
      FROM public.studio_members sm
     WHERE sm.user_id   = auth.uid()
       AND sm.studio_id = ANY(v_studios)
       AND sm.role      = 'teacher'
     ORDER BY sm.created_at
     LIMIT 1;

    IF v_studio_id IS NULL THEN
        v_studio_id := v_studios[1];
    END IF;

    INSERT INTO public.teacher_details (
        profile_id,
        studio_id,
        address,
        birth_date,
        specialties
    )
    VALUES (
        auth.uid(),
        v_studio_id,
        p_address,
        p_birth_date,
        COALESCE(p_specialties, '{}'::UUID[])
    )
    ON CONFLICT (profile_id) DO UPDATE
       SET address     = EXCLUDED.address,
           birth_date  = EXCLUDED.birth_date,
           specialties = EXCLUDED.specialties,
           studio_id   = EXCLUDED.studio_id,
           updated_at  = now();

    UPDATE public.profiles
       SET has_completed_onboarding = true
     WHERE id = auth.uid();

    RETURN v_studio_id;
END;
$$;

-- Legacy RPC grant hygiene: called by authenticated users only.
REVOKE ALL ON FUNCTION public.save_teacher_onboarding_details(VARCHAR, DATE, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_teacher_onboarding_details(VARCHAR, DATE, UUID[]) TO authenticated;

-- link_self_as_teacher (migration 010): admin-guarded replacement for the
-- revoked client INSERT on studio_members. Replaces the owner flow "add me as
-- teacher of my own studio": the caller must already hold an admin membership
-- in p_studio_id, and re-linking is a no-op (ON CONFLICT DO NOTHING).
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

-- create_member_invitation (migration 010): admin-guarded invitation creation.
-- Normalizes the email to lower+trim, refuses to invite an email that already
-- has a membership in the studio, and expires any previous unconsumed
-- invitation for the same email+studio so the unique partial index never blocks
-- a re-invite.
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

-- complete_onboarding (migration 010): self-guarded replacement for the direct
-- client update of profiles.has_completed_onboarding, which is no longer
-- writable through the column grant on profiles.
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

-- mark_attendance (migration 010): teacher of the class OR admin of the
-- enrollment's studio. A column GRANT cannot differ per row, so the per-row
-- permission lives in this RPC instead of an UPDATE policy on enrollments. Only
-- attendance_status is touched. Status values mirror the enrollments CHECK
-- constraint; the client already maps 'present' -> 'attended' before calling.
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

-- self_enroll (migration 010): replaces the client INSERT policy on enrollments.
-- A student can only enroll themselves in a class of their own studio;
-- studio_id is derived from the class (never trusted from the client),
-- attendance_status is forced to 'pending' and plan_id stays NULL.
-- Migration 011: the physical-DELETE self policy was dropped; self-cancellation
-- goes through self_cancel_enrollment (logical, audited).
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

-- ==========================================================
-- 17b. DROP-IN MONETIZATION (migration 011)
-- Class suelta: planless students book a single class (payment
-- collected in person); admin sells/collects; cancellations are
-- logical and listed to the teacher.
-- ==========================================================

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

-- update_member_profile (migration 010): admin-guarded profile edit. The target
-- profile's studio is resolved through its studio_members rows; the caller must
-- hold an admin membership in one of them. Only the whitelisted fields are
-- writable and NULL params leave the existing value untouched.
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

-- save_student_onboarding_details (migration 010): self-guarded mirror of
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

-- ==========================================
-- record_payment: atomic payment + profile update + plan-change audit
-- (migration 009)
-- ==========================================
-- Performs payment insert, profile update (expiration + optional plan
-- assignment) and the plan_changes audit row in ONE transaction: a failure
-- rolls everything back, so there is no "assignment without audit" state.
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

-- ==========================================
-- assign_student_plan: atomic plan assignment + audit (migration 009)
-- ==========================================
-- Assignment with the month-end expiration convention computed server-side
-- plus the plan_changes audit row, in one transaction.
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
-- 17b. RPC EXECUTE HARDENING (migration 010)
-- ==========================================
-- Supabase default privileges grant EXECUTE on new functions to anon. The
-- functions above are already revoked from PUBLIC and granted to authenticated
-- only; this explicit revoke keeps anon out even if default privileges change.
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

-- ==========================================
-- BOOTSTRAP — Default studio for fresh installs
-- ==========================================
INSERT INTO public.studios (name, slug)
VALUES ('Mi Estudio', 'mi-estudio')
ON CONFLICT (slug) DO NOTHING;
