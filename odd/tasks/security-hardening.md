# Feature: Security Hardening (pre-public launch)

## Goal

Close every privilege-escalation and data-exposure path before opening the app to the
general public. Audit source: Engram obs 640 (security audit of repo `versatile`, 2026-12-22).
Blocks the "fábrica de verticales" refactor (must land first).

## Product decisions (owner, 2026-12-22)

1. **Students**: read-only self-scope. A student sees own classes/payments/profile and can
   write nothing. All sensitive writes are admin-only.
2. **Roles**: invitation-only. No self-assigned roles ever. `password123` dies.
3. **Auth path**: SMTP from day one. Self-service invitation + password reset by email
   (`resetPasswordForEmail`). SMTP configured in Supabase dashboard (owner task).

## Security model (target state)

- **Signup**: open endpoint stays available but the `handle_new_user` trigger REJECTS any
  signup whose email has no unconsumed row in `studio_invitations`. Role and studio_id are
  resolved server-side from the invitation row; client metadata (`raw_user_meta_data.role`
  / `.studio_id`) is ignored entirely. (Kills blockers #1–#3 by construction.)
- **Invitations**: `studio_invitations` (email, studio_id, role ∈ {teacher, student},
  created_by admin, expires_at, consumed_at). Created only by an admin-guarded RPC.
- **Admin membership ops**: client INSERT on `studio_members` is revoked. The owner's
  "add me as teacher of my own studio" flow becomes the admin-guarded RPC
  `link_self_as_teacher(studio_id)` (SECURITY DEFINER, checks caller is admin of studio).
- **RLS role-scoping** (in addition to tenant scoping):
  - Writes (INSERT/UPDATE/DELETE) on `payments`, `commissions`, `classes`, `enrollments`,
    `plans`, `student_details`, `teacher_details` → admin of the studio only.
  - Reads: student self-scope on `payments` (`student_id = auth.uid()` profile join) and
    own `student_details`/`teacher_details`; admins+teachers keep studio-wide reads.
  - `profiles` self-update column-scoped (`full_name`, `phone`) + `WITH CHECK` keeping
    `role`, `studio_id`, plan fields unchanged; role/plan changes server-side only.
- **RPCs**: `record_payment`, `assign_student_plan`, `get_financial_balance` gain an
  admin-of-studio guard; `REVOKE ALL ... FROM PUBLIC, anon` + explicit `GRANT EXECUTE ...
  TO authenticated`.
- **Worker**: `workers_dev = false`; reminder windows computed in `STUDIO_TIMEZONE`
  (not UTC slices); errors logged, not swallowed. Defense-in-depth `studio_id` filters.

## Tasks (dependency order)

- [ ] **T1 — DB migration 010 (security hardening)**: new migration
      `database/migrations/010_security_hardening.sql` per repo convention
      (Purpose/Safety/Idempotent header, BEGIN…COMMIT) + full mirror into
      `database/schema.sql` in the same commit. Contents: `studio_invitations` table;
      `handle_new_user` rewrite (invitation-only, ignore metadata); drop
      `studio_members_insert_self`; new admin-guarded `link_self_as_teacher` RPC;
      `create_member_invitation` RPC; column-scoped `profiles_update_own`; role-scoped
      write policies on the seven tables above; student self-scoped reads; admin guards +
      REVOKE/GRANT on the three financial RPCs. Owner applies the SQL in Supabase
      (agent never touches production DB) and then deletes the migration file per
      existing convention — `schema.sql` remains the source of truth.
- [ ] **T2 — Supabase dashboard config (owner, manual)**: SMTP custom (Resend/SendGrid),
      Email confirmation ON, leaked-password protection ON, auth rate limits / CAPTCHA.
      Written up as a checklist the owner runs in the dashboard. Gate: without email
      confirmation ON, the invitation trigger is the only guard (already sufficient), but
      confirmation is still required for the self-service flows.
- [ ] **T3 — Frontend adoption of the new security RPCs** (the SQL side is done; these
      client flows are now denied by RLS and MUST be rerouted):
      1. `usersService.createUser` (metadata signup) → `create_member_invitation` RPC;
         admin modals lose the password field; new public `/register` page for invited
         users; remove `password123` from forms/tests.
      2. `usersService.addSelfAsTeacher` → `link_self_as_teacher` RPC +
         `complete_onboarding` RPC.
      3. `usersService.saveOnboardingDetails` → `save_student_onboarding_details` RPC
         (the RPC also sets `has_completed_onboarding`).
      4. `enrollmentsService.enrollStudent` (student context) → `self_enroll(p_class_id)`
         RPC (forces attendance_status='pending', studio derived server-side; capacity
         still app-enforced). `unenrollStudent` stays (self-delete policy).
         `toggleStudentBooking` (student UPDATE) must be redesigned to delete+rebook or
         dropped — student UPDATE on enrollments is denied by design.
      5. `attendanceService.markAttendance` → `mark_attendance` RPC; tighten the TS union
         ('confirmed' is not a valid DB value).
      6. Admin profile edits (email/promo) → `update_member_profile` RPC; EMAIL is
         deliberately excluded (desyncs auth.users) — email changes deferred to an
         auth-level flow (documented in migration §8b).
      7. Forgot-password (`resetPasswordForEmail`) + `/reset-password` route.
      Tests follow RED→GREEN where applicable.
- [ ] **T4 — react-router audit fix**: `npm audit` high (open redirect / XSS / DoS in
      react-router 6–7.18). `npm audit fix`, verify suite + build green.
- [ ] **T5 — Worker hardening**: `workers_dev = false` in `wrangler.toml`; timezone-aware
      reminder windows using `STUDIO_TIMEZONE`; log delivery errors; align
      `@supabase/supabase-js` floor with root. Owner redeploys the worker (their decision).
- [ ] **T6 — Remaining dashboard-only items (owner)**: verify no leaked keys via GitHub
      secret scanning; Storage bucket policies for `medical_certificate_url`;
      DB backup/PITR schedule decision (links to backlog pg_dump item).

## Out of scope (documented, not scheduled here)

- Edge Function / inviteUserByEmail flow (superseded by invitation-trigger design for now).
- Multi-studio UX for teachers with several memberships (fetchMemberships already ordered).
- Full E2E auth test harness (refactor phase).

## Evidence log

| Task | Commit | Notes |
|------|--------|-------|
| T1   | `6b09ef6` `23c695b` `d451422` | applied by owner in Supabase (incl. drift self-heal for student_details/plan_changes studio_id + restored tenant-SELECT drops); 6 negative checks PASSED live via student impersonation |
| T2   | — (owner dashboard) | DONE: SMTP via Gmail app-password (invite email received live), Site URL https://versatile-seven.vercel.app + redirect URLs (prod/** + localhost:5173/**), Confirm email ON, min password 8 letters+digits. Leaked-password protection is Pro-plan-only → moved to T6 |
| T3   | `fc75c3c` `0c7bebc` `917cbad` | code-complete in 3 slices (services A; hooks/modals B1; auth pages B2). Suite 864/864, tsc/lint/build clean. E2E invitation flow pending live validation |
| T4   | `986ddd7` | react-router-dom ^7.17.0 → ^7.18.8; npm audit --omit=dev = 0 vulns. Remaining advisories are dev-only tooling; npm 11.5.2 arborist bug (edgesOut) blocks audit fix / overrides — accepted dev-only debt |
| T5   | `c2ea388` | workers_dev=false; timezone-aware reminder windows (STUDIO_TIMEZONE, DST-safe); scoped error logging; VAPID_PUBLIC_KEY removed; supabase-js floor ^2.107.0. Worker tests 21/21; owner redeploys the worker |

## Verification

- Migration idempotence reviewed; owner applies 010 in Supabase and confirms.
- Full suite (`npm test`) + `tsc -b` + `npm run lint` + `npm run build` green per task.
- Negative-path spot checks documented for the owner to run in prod after applying 010:
  student trying UPDATE payments → RLS reject; signup without invitation → rejected;
  student calling `record_payment` → guard reject.
