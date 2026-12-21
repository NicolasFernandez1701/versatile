# Feature: Normalización de schema (DB vs repo)

## Context
El usuario reportó "no puedo borrar profesores pero sí clases". La investigación reveló
schema drift en dos direcciones:

- **DB live → repo**: la DB live creó `teacher_details` sin `studio_id`. El commit
  `64b3531` restauró la columna en `database/schema.sql` pero nunca existió la migración
  que la agrega a ambientes ya creados. El RPC de la migración 007
  (`save_teacher_onboarding_details`) inserta esa columna y falla con
  `column "studio_id" of relation "teacher_details" does not exist` en el paso 3 del
  onboarding de profesor.
- **Repo → migraciones**: `database/schema.sql` NO incluye el contenido de las
  migraciones 002 (`payments.is_first_payment`) ni 003 (tabla `plan_changes`,
  `enrollments.plan_id`, índice `idx_enrollments_student_date`). Un bootstrap fresco con
  el schema actual rompería el registro de pagos y la auditoría de planes.
- Confirmado además: la migración 006 (`unlink_studio_member`) SÍ está aplicada en la DB
  live (`to_regprocedure` → true).

## Decisiones
- `schema.sql` es bootstrap destructivo (15 `DROP TABLE ... CASCADE`): nunca correrlo
  sobre la DB live. La normalización de la DB live se hace solo con migraciones
  forward idempotentes.
- Toda modificación de schema debe tener su migración numerada; `schema.sql` se mantiene
  como espejo del estado final para ambientes nuevos.

## Tasks
- [x] 1. Incorporar contenido de migración 002 en `schema.sql`
      (`payments.is_first_payment`). Commit: `1a13562`
- [x] 2. Incorporar contenido de migración 003 en `schema.sql`
      (tabla `plan_changes` + RLS + `enrollments.plan_id` + índice). Commit: `1a13562`
- [x] 3. Crear migración `008_teacher_details_studio_id.sql` (idempotente: columna,
      backfill desde profiles, NOT NULL con guard). Commit: `561575e`
- [x] 4. Verificación: tests del repo (`vitest`) — 804 tests OK (81 archivos). SQL de
      paridad entregado en la conversación (pendiente de ejecución por el usuario).

## Estado
- Migración 008 lista para que el usuario la ejecute en Supabase (desbloquea el
  onboarding de profesor).
- Health check final de paridad pendiente de ejecución por el usuario.
- Bug original (desvincular profesores): pendiente de reproducir con la cuenta nueva
  del usuario ya arreglada; hipótesis restante es de datos (rol del usuario reportado).
