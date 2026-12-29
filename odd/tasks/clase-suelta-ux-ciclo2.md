# Feature: Clase suelta (drop-in) + UX ciclo de pruebas 2

Production batch on main: build the complete drop-in class monetization (reserve without plan, pay in person), fix student self-cancel UX, give the teacher enrollment/drop lists via logical cancellation, and clarify the finance breakdown wording. The refactor (dev) is blocked on this batch per owner.

## Specs

S1 (clase suelta — socio): "el socio tambien tiene que poder ver la grilla y anotarse en la clase y darse de baja de forma independiente. Para eso tambien tiene que poder visualizar el precio del a clase suelta, poder pagarlo o dejarlo reservado para pagar presencialmente en efectivo" — students WITHOUT an active plan can book a single class from the grid: the grid shows the class drop-in price; booking creates a reservation marked "pendiente de pago"; the student can cancel it themselves.

S2 (clase suelta — pago): "asi el alumno puede pagar por fuera con efectivo o transferencia y el admin lo registra" — payment is in person (cash/transfer). The admin records the drop-in payment (amount defaults to the class drop-in price, overridable) and the reservation becomes paid. No payment gateway in v1. A paid marker must be visible to both admin and student.

S3 (clase suelta — admin): the admin can also register a drop-in sale directly (pick student + class + date, price defaults to the class price) — recommended option confirmed by owner.

S4 (precio base): "las clases tienen 2 tipos de monetizaciones, la venta de la clase suelta y el precio que engloba el plan" — classes.base_price becomes the real drop-in price: relabel to "Precio de clase suelta (sin plan)" with help text, required and validated, consumed by the drop-in flow (no longer a dead number).

S5 (baja alumno): "Los alumnos no pueden darse de baja de una forma rapida y clara, pesimo para gente grande" + owner decision: big labeled button (no circular icon affordance), generous touch target, and a clear confirmation modal with plain wording ("¿Querés cancelar tu lugar en [clase] el [día]? Se libera tu cupo.") before the cancel executes.

S6 (listas profesor): "El profesor tampoco puede ver quienes se anotaron y quienes se bajaron.. Deberiamos tener listas no?" + owner decision "Baja lógica + listas": unenrollment becomes logical (the enrollment row is kept, marked cancelled) and the teacher gets lists for their class: current attendees/enrolled and drop-outs (with date). Requires DB migration (owner-applied) + policy updates.

S7 (finanzas): "En el desglose financiero que es el total calculado y el total sobreescrito? NO entiendo de donde salio esto" + owner decision "Rename + historial claro": the payment modal wording becomes plain Spanish ("Ajuste manual (opcional)", "Total calculado automáticamente", "Total a cobrar") and the finance history shows original vs adjusted amounts explicitly instead of just "Editado manualmente".

S8 (non-goals): no payment gateway in this batch; no changes to plan monetization; migrations are owner-executed in Supabase and mirrored in database/schema.sql per repo convention.

## Tasks

T1 (S4+S1+S2+S3 design) — DB design + migration 011: drop-in booking support (enrollments payment state, payments class link, self_enroll drop-in RPC or extension, RLS policies for drop-in booking/reading/cancelling without plan), mirrored in database/schema.sql. Owner applies in Supabase. Route: inline design first, then implement. Commit: —

T2 (S1) — student drop-in booking UI: grid shows drop-in price for planless students; booking flow with "pendiente de pago" state; student sees their drop-in reservation price/state. Route: inline. Commit: —

T3 (S2+S3) — admin drop-in sale: "Registrar clase suelta" flow (student + class + date + price, creates reservation + payment or marks existing pending reservation paid). Route: inline. Commit: —

T4 (S5) — student cancel UX: big labeled cancel button + confirmation modal in the student reservations flow. Route: inline. Commit: —

T5 (S6) — logical cancellation: services stop deleting enrollment rows (UPDATE attendance_status='cancelled'), student self-cancel path included; teacher class view lists enrolled vs dropped with dates. Route: inline. Commit: —

T6 (S7) — finance wording + history amounts: RecordPaymentModal labels in plain Spanish; finance history shows original/adjusted amounts explicitly. Route: inline. Commit: —

T7 — gate + deploy: full gate, owner push authorization, Vercel deploy, port to dev after production verification.

T8 (owner-ordered, mandatory) — port this ENTIRE batch to the dev refactor after deploy (same drill as role-gating: worker + review + fabrica-verticales evidence). The owner made it a prerequisite gate for continuing the refactor.

## Log

L1 (2026-12-29, verbatim): "En main quedaron muchas cosas andando mal: No se entiende que es el precio base al crear una clase / Los alumnos no pueden darse de baja de una forma rapida y clara, pesimo para gente grande / El profesor tampoco puede ver quienes se anotaron y quienes se bajaron.. Deberiamos tener listas no? / En el desglose financiero que es el total calculado y el total sobreescrito? NO entiendo de donde salio esto"

L2 (2026-12-29): Owner decisions: listas del profesor = "Baja lógica + listas"; finanzas = "Rename + historial claro"; baja alumno = "Botón claro + confirmar"; precio base → full drop-in flow: "Quiero que hagamos todo el flujo e integremos correctamente lo de la clase suelta, quiero todo completo. No podemos continuar el refactor sin esto primero"; modelo de cobro = admin registra + socio reserva y paga presencial (opción A), sin pasarela en v1.

L4 (2026-12-29, owner): VS Code reportó 3 errores TS en worker/src/index.ts (ScheduledEvent sin import, ts2304 L113; 2 casts a EnrollmentRow incompatibles con el join de classes, ts2352 L153/L212). ANOTADO PARA CORREGIR: arreglar los errores + agregar typecheck propio al worker (deuda conocida: el build del root no lo cubre). Nota: la migración 011 no tocó columnas leídas por el worker; los errores son preexistentes a este batch.

L3 (2026-12-29): Exploration findings (gentle-ai-explore, dev tree): base_price is consumed by NOTHING today (form + DB column only; commissions table exists but nothing writes it); student cancel is 1-tap without confirmation, styled as a small circular icon-btn, only visible on the weekly grid; teacher sees padrón (no dates/status) + today's attendance, no dropped list (rows are physically deleted); "Total Calculado/Sobreescrito" appear only in RecordPaymentModal (calculation.total vs manual amountOverride), finance history only marks "Editado manualmente".

L5 (2026-12-29): Batch completo commiteado en 3 slices: 671ce40 (migración 011 + espejo), 1608918 (socio: clase suelta + precio + badges), 5bbdfd1 (venta admin, baja lógica, listas profesor, finanzas claro, estilos inline extraídos, tipos a *.types.ts, probes actualizados). Gate final: tsc 0, lint 0, suite 938/938, build 0, GGA passed en cada commit. La review nativa del rango completo (58094de..5bbdfd1) se detuvo con lens_context_budget_exceeded (4107 líneas superan el presupuesto del reviewer): PENDIENTE PARA MAÑANA, ANTES DEL PUSH — revisar como candidatos encadenados: (a) 58094de..671ce40 (816 líneas, migración), (b) 671ce40..1608918 (520, socio), (c) 1608918..5bbdfd1 (3587 — si también excede, dividir por commit/subconjunto). Escalar item 2 (flujo monetario) en cada una. MIGRACIÓN: el owner ya aplicó la 011; la versión final incluye get_class_active_counts agregada DESPUÉS → re-correr database/migrations/011_dropin_monetization.sql entera (idempotente) antes del deploy.

L6 (2026-12-29): Native chained reviews COMPLETE — (a) migration+hardening APPROVED (review-daf72d3f7b4b5072 line after 6 correction rounds: R1-001 sell_dropin arbitrary-row handler, R1-002 audit-destroying self-cancels, R1-003/R3-race payment collection TOCTOU, R1-001b self-DELETE policy bypass, R1-001c same-day unpaid-debt hole, R1-001d reactivation repurposing cancelled rows, orphaned END IF syntax, NaN amounts), (b) student slice NOT-DUE (medium, under budget), (c) admin/teacher half APPROVED (review-a3343ce3e7e7a376, 3 lenses, 0 blockers). Advisories for the backlog: get_class_active_counts exposes counts of classes a teacher does not teach (restrict to assigned classes); duplicate count-merge in 3 hooks; getEnrolledStudents name now misleading (excludes cancelled); drop-in amount 0 sentinel ambiguity; teacher Bajas list path untested end-to-end (page mocks the hook); self_enroll legacy RPC still lacks server-side capacity/quota guard (pre-existing); NULL attendance_status excluded by partial index predicate; no DB integration tests for the RPC state machines. CRITICAL FOR DEPLOY: the owner applied migration 011 BEFORE the hardening rounds — re-run database/migrations/011_dropin_monetization.sql in Supabase BEFORE pushing/deploying (idempotent; replaces the unguarded functions, drops enrollments_self_delete, fixes the constraint-name drop). Branch ready for owner push authorization: feat/dropin-ux-batch @ 0f2c270, gate tsc 0 / lint 0 / 938/938 / build 0.
