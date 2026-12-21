-- ==========================================
-- VERSATILE - MIGRATION 008: teacher_details.studio_id
-- ==========================================
-- Purpose : Add the studio_id column to public.teacher_details that
--           schema.sql has carried since commit 64b3531 but that never
--           received its own migration. Without it, the
--           save_teacher_onboarding_details RPC (migration 007) fails with
--           'column "studio_id" of relation "teacher_details" does not exist'
--           at the final teacher onboarding step.
-- Safety  : Additive column + data backfill from profiles.studio_id. Existing
--           rows keep their data; NULLs are resolved from the profile's studio.
-- Idempotent: Safe to re-run — uses IF NOT EXISTS and guards the NOT NULL
--             switch so it only runs once every row has a studio.
-- ==========================================

BEGIN;

-- ==========================================
-- SECTION 1 — Add the column (nullable until the backfill runs)
-- ==========================================

ALTER TABLE public.teacher_details
    ADD COLUMN IF NOT EXISTS studio_id UUID REFERENCES public.studios(id) ON DELETE CASCADE;

-- ==========================================
-- SECTION 2 — Backfill from the profile's studio
-- ==========================================

UPDATE public.teacher_details td
SET    studio_id = p.studio_id
FROM   public.profiles p
WHERE  p.id = td.profile_id
  AND  td.studio_id IS NULL;

-- ==========================================
-- SECTION 3 — Enforce the schema contract (NOT NULL)
-- ==========================================
-- Only enforced when the backfill covered every row; if any NULL survives the
-- owner should inspect those rows manually instead of getting a cryptic error.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.teacher_details WHERE studio_id IS NULL
    ) THEN
        ALTER TABLE public.teacher_details
            ALTER COLUMN studio_id SET NOT NULL;
    END IF;
END
$$;

COMMIT;

-- ==========================================
-- END OF MIGRATION 008
-- ==========================================
-- Summary of changes:
--   1. Added public.teacher_details.studio_id (UUID -> studios.id ON DELETE CASCADE)
--   2. Backfilled existing rows from profiles.studio_id
--   3. Enforced NOT NULL once no NULL rows remain
