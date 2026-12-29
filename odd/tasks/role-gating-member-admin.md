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

L5 (2026-12-28): Native review of the feature approved (lineage review-3cce98f718a90777, tier high via escalation item 2): 3 reviewers, 0 blockers, 5 advisory findings. Independent verifier: all S1-S6 PASSED + architecture PASSED, gate observed 882/882, DB untouched. Owner then ordered: "Arregla todo, esto es para mergear a main".

L6 (2026-12-28): Advisory resolution (commit f3d25b3): R2-hardcoded-badge-colors fixed with existing --badge-* tokens (dark overrides removed, tokens already theme-aware); R2-misleading-alias fixed (deleteStudent alias renamed to deleteUser at call site); R2-unused-fetch-surface fixed (fetchInvitations removed from UseInvitationsResult; internal refetch only). R3-001 REFUTED by test: useAsyncResource.refetch() never rejects (failures go to error state, waiters always resolve) — the "error after successful revoke" scenario cannot occur; test kept as a pin of that contract. R3-002 addressed: 'Vencida' badge path now covered by a deterministic past-expiry test (commit f3d25b3); durable verifier probes committed as src/__verifier_probes__/durable.probe.test.tsx (commit 9eb96c2, 7/7). Gate after fixes: tsc 0, lint 0, suite 891/891 (884 + 7 probes).

L7 (2026-12-28): Cold-start bug found in real test-cycle-2 bootstrap (owner ran it on iPhone): the specialties onboarding step rendered an eternal "Cargando especialidades..." when the specialties table is empty (freshly reset DB — schema deliberately does not seed them; they are born from admin-created classes). The hook swallowed fetch errors to console only. Fixed in `e835ddd`: explicit loading/ready/empty/error state machine (SpecialtiesState) with retry button and admin-explainer empty message; footer buttons recomposed through the shared Button icon prop (no hacked margins, no wrapping labels, no stray Check during saving); Finalizar disabled until ready. Same commit carries the mobile scroll fix: .admin-layout/.admin-content now use 100dvh (with 100vh fallback) + overscroll-behavior: contain — iOS Safari 100vh ignores the dynamic toolbar, which made the page scroll bounce back and left the bottom logout button unreachable. Also: schema reset bug fixed in `cec5a86` (plan_changes was never dropped → full re-run failed with 42P07). Owner feedback: must work in every browser/OS; dvh ships with a vh fallback by design. Gate after all fixes: tsc 0, lint 0, suite 896/896.

L8 (2026-12-28): Recurring git incident in this worktree (3x): `git add` stages an index entry whose blob object is never written → commit fails with "error: invalid object ... for <path>" after GGA passes. Repair recipe: loop `git ls-files -s` checking `git cat-file -e` for every staged sha; re-add the affected file (or `git hash-object -w --path=<file> <file>`) until the blob exists; then commit. Note: `git hash-object` without --path does not apply clean filters (CRLF), so its hash can differ from the index entry.

L9 (2026-12-29): Third native review approved for the full merged range (lineage review-73d603b318b4ff40, tier medium, 3 lenses, 0 blockers; one SUGGESTION for the backlog: `canRemove={isAdmin}` is redundant inside the `isAdmin` render guard in AdminCalendarPage.tsx:236). Merged fast-forward to main @ b84a82c in the primary clone, gate re-verified there (tsc 0, lint 0, suite 907/907 — main has more test files than the feature worktree because dev-era page tests are present), pushed to origin/main (e9e4439..b84a82c) with owner authorization "Si"; Vercel auto-deploy watched until the new bundle hash replaced index-DTtaIpiU.js. Post-deploy verification for the owner: profile scroll reaches the logout button on iPhone, invitations page in the admin menu, profile switcher admin⇄teacher.
