# Feature: Role gating + admin member management (main)

Production-cycle changes on main: enrollment actions become admin-only in the UI (students keep self-book/self-cancel), enrollment mutations fail loud on 0-row RLS-filtered writes, admin UI gains student unlink and pending-invitation management. DB schema is NOT modified; DB already enforces admin-only via RLS/RPCs.

## Specs

S1: "Los profesores no pueden inscribir/desinscribir alumnos de las clases, eso solamente lo hara el Admin" — no teacher UI affordance for creating or deleting enrollments of others; the shared calendar grid exposes enrollment management only to admin. Student self-book/self-cancel stays (owner decision 2026-12-28).

S2: "tampoco tienen que poder borrar alumnos, eso tambien solo lo hace administracion" — no student deletion/unlink affordance outside admin routes.

S3: Enrollment mutations must fail loud: a write affecting 0 rows (RLS-filtered) returns an explicit error, never fake success. Audit evidence: teacher/student silent no-op success via useEnrolledStudentsRemoval.ts:33-35 and services that only check PostgREST error.

S4: "no tenemos absolutamente nada en la UI para que el admin pueda desvincular alumnos" — admin can unlink a student from the studio via the existing unlink_studio_member RPC (same guards as teachers; last-admin guard preserved by the DB).

S5: Admin can list pending studio_invitations and revoke them (DB policies already admin-scoped; create_member_invitation RPC unchanged).

S6 (non-goals): no DB schema changes; no change to self_enroll RPC; DB cleanup for the new production test cycle is a separate owner-executed step (full schema.sql re-run + auth.users purge via dashboard).

## Tasks

T1 (S3) — fail-loud enrollment mutations: enrollmentsService.enrollStudent/unenrollStudent and classesService.cancelEnrollment verify affected rows and throw on 0; hooks surface the error; service tests for 0-row and normal cases. Route: inline. Commit: `4e3b1e2` (gate: tsc 0, lint 0, suite 861/861)

T2 (S1+S2) — role-scoped calendar UI: enrollment management (EnrolledStudentsModal add/remove) visible only for admin on the shared grid; student keeps own Cancelar on /student/classes; teacher page untouched (attendance only). Route: inline. Commit: `8284cbb` (gate: tsc 0, lint 0, suite 866/866)

T3 (S4) — admin student unlink action on StudentsPage with confirmation modal, calling usersService.deleteUser(id, 'student'). Route: inline. Commit: `0981c45` (gate: tsc 0, lint 0, suite 871/871; GGA fix: StudentCardProps moved to StudentCard.types.ts per AGENTS.md §2)

T4 (S5) — invitations management: admin page listing pending studio_invitations with revoke action (new service functions + hook). Route: worker (`gentle-ai-worker`) + parent verification. Commit: `44a10f5` (gate: tsc 0, lint 0, suite 882/882; GGA fixes: OverflowMenuProps → OverflowMenu.types.ts, UseInvitationsResult → invitations.types.ts). DB check: studio_invitations role CHECK ('teacher','student') matches InvitationRole; admin-scoped SELECT/DELETE policies exist (schema.sql:491-522), no schema change needed.

## Log

L1 (2026-12-28, verbatim): "Primero que nada hay que modificar algunas acciones. Los profesoresn o pueden inscribir/desinscribir alumnos de las clases, eso solamente lo hara el Admin, tampoco tienen que poder borrar alumnos, eso tambien solo lo hace administracion.. Ademas, no tenemos absolutamente nada en la UI para que el admin pueda desvincular alumnos, profesores, etc. Releva y decime que falta y que tenemos. Luego tambien tenemos que limpiar toda la base de datos, tenemos que dejarla limpia para un nuevo ciclo de pruebas en produccion"

L2 (2026-12-28): Owner decisions: student keeps self-cancel of own reservation ("Sí, mantenerla"); scope includes S4 invitations management ("Incluir S4 (invitaciones)").

L3 (2026-12-28): Audit by gentle-ai-explore on main @ e9e4439: DB already enforces admin-only enrollment INSERT/UPDATE/DELETE (schema.sql:930-1000) and admin-guarded unlink_studio_member (schema.sql:1329-1410); bugs: shared AdminCalendarPage renders enrollment-delete affordance for teacher/student with silent 0-row success; no admin UI to unlink students or manage invitations.

L4 (2026-12-28, owner): "Estos cambios en la logica que estamos aplicando partiendo desde main, claramente se tienen que trasladar al refactor que pausamos, pero eso lo hacemos luego." — After this feature is done, port the role-gating logic changes (T1-T4) onto the paused dev branch (factory refactor: files moved to platform/, src/ui; AdminCalendarPage/EnrolledStudentsModal/users.service have new paths there). Deferred on purpose; dev stays frozen at 1bddc1e until then.
