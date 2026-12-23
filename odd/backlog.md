# Backlog Versatile

Fuente única de deuda técnica y mejoras pendientes. Espejo Engram: `versatile/backlog`.

## Estrategia acordada (2026-12-21)

1. Estabilizar `main` con un batch de fixes (rama `fix/main-stability-batch`).
2. Tag `v1-operativo` cuando el batch verifique verde.
3. Abrir `dev` y ejecutar el refactor "fábrica de verticales"
   (`C:\Users\NicoE\Desktop\Plan-Migracion-Versatile-Fabrica.md`) con la técnica
   strangler-fig: slices incrementales mergeadas a `main` una por una, cada una
   invisible para el usuario. `main` siempre deployable. Decisión registrada:
   NO reiniciar el proyecto desde cero (ver Engram obs 637).

## Batch: estabilidad de main (en curso)

| # | Ítem | Estado | Commit |
|---|------|--------|--------|
| 1 | Migración 009: RPC `record_payment` atómica (pago + perfil + auditoría en una transacción) y RPC `assign_student_plan` atómica; servicios migrados a los RPC | código listo, SQL pendiente de ejecución por el usuario | `f7605dc` |
| 2 | Fix falla silenciosa: propagar el error del upsert de specialties | ya estaba resuelto (commit 98a4b9f, con test) | `98a4b9f` |
| 3 | Fix `fetchMemberships`: `ORDER BY created_at` determinista + test + tipo de fila en types | hecho | `cfe6dc6` |
| 4 | CI básico en GitHub Actions (lint + tests + build) | hecho | `6ca931b` |

## Pendiente después del batch

| # | Ítem | Fuente |
|---|------|--------|
| 5 | Preseleccionar alumno en Finanzas desde el modal de Students (`?studentId=` + que `RecordPaymentModal` lo abra) | obs 584 §3.1 |
| 6 | Ofrecer el plan actual aunque esté inactivo en el selector de Students | obs 584 §3.2 |
| 7 | Backup `pg_dump` — **anclado al primer cliente real** (decisión owner 2026-12-22: hoy el dato es fake, se corre `pg_dump` el día que se cargue el primer studio/producto real, antes de tocar nada) | obs 630 |
| 8 | `password123` como credencial default (decisión de producto; mitigada por onboarding forzado) | obs 589 |

## Se resuelven dentro del refactor (no antes)

- `useAsyncResource`: limpiar `error` al arrancar un fetch (exige fusionar sus 3 slots de estado).
- Adoptar la primitiva en los 25+ `.catch(console.error)` restantes.
- E2E (fase F5 postergada del health overhaul).
- `var(--text-color)` inexistente en `StudentDashboard`, warning chunk >500 kB, import dinámico de `useUsersStore`.
- Podar ramas integradas + stashes.
