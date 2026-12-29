-- ============================================================
-- MIGRATION 012: MULTI-ROLE MEMBER MANAGEMENT (RPCs)
-- ============================================================
-- Purpose:
--   1. Let a studio admin grant the `teacher` or `student` role to an
--      existing member of the studio without deleting their other roles.
--   2. Let a studio admin revoke the `teacher` or `student` role from a
--      member, deleting ONLY that role's studio_members row. Removing the
--      teacher role unassigns the classes taught in that studio. The member
--      can never be left without any role (full unlink stays in
--      unlink_studio_member).
--   3. The `admin` role is NOT manageable from these RPCs (SQL-only).
-- Safety: idempotent (CREATE OR REPLACE FUNCTION only); no table, column or
--   policy changes. Both functions are SECURITY DEFINER with an explicit
--   admin-of-studio guard and explicit REVOKE/GRANT grants.
-- ============================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. ADMIN: add a manageable role (teacher/student) to an existing member
-- ----------------------------------------------------------------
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

-- ----------------------------------------------------------------
-- 2. ADMIN: remove a single manageable role (teacher/student) from a member
-- ----------------------------------------------------------------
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

-- ----------------------------------------------------------------
-- 3. GRANTS (repo convention: explicit authorization inside SQL)
-- ----------------------------------------------------------------
REVOKE ALL ON FUNCTION public.add_member_role(UUID, UUID, VARCHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_member_role(UUID, UUID, VARCHAR) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.add_member_role(UUID, UUID, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_member_role(UUID, UUID, VARCHAR) TO authenticated;

-- Migration 012: recreate unlink_studio_member with the membership advisory
-- lock, so a full unlink can never race with add_member_role re-granting a
-- role to the just-unlinked user. Body identical to the schema.sql version
-- (RETURNS INTEGER) plus the serialization line.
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

REVOKE ALL ON FUNCTION public.unlink_studio_member(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlink_studio_member(UUID, UUID) TO authenticated;

COMMIT;
