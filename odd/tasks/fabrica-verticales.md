# Feature: Fábrica de verticales (refactor strangler-fig)

Plan maestro: `C:\Users\NicoE\Desktop\Plan-Migracion-Versatile-Fabrica.md` (fases F0-F10).
Espejo Engram: `odd/fabrica-verticales/tasks`. Regla de oro por slice:
`git mv` + shim de una línea + suite verde + 1 commit, nunca a `main` directo.

## Estado (kickoff 2026-12-22)

- `dev` creada y pusheada (CI activa). Rama de slice: `factory/*` → merge a `dev`.
- Tag `v1.0` en main como punto de rollback pre-fábrica.
- `database/baseline.sql` commiteado (snapshot del esquema post-010; dump completo
  de datos anclado al primer cliente real — decisión del owner, obs 643).

## Fases

- [ ] **F0 Preparación** — ADAPTADO (decisión owner): backup completo de datos
      diferido al primer cliente real; esquema baseline hecho; tag v1.0 hecho.
      Pendiente: branch protection de `main` en GitHub (solo merges desde dev).
- [ ] **F1 Correcciones de usuario** — esperando la lista de bugs/roces del owner.
      Bugs → arreglar ahora (fix/* → dev); features → backlog.
- [x] **F2 Apertura de dev** — hecho (dev + CI).
- [ ] **F3 Extracción de platform** (7 slices, las estimaciones del plan quedaron
      cortas: hoy son 35.6k LOC, 69 llamadas supabase.from() sobre 11 tablas):
  - [x] **S1 DB** `supabase.ts` → `platform/db/` (9dccbaf)
  - [ ] **S2 Auth** `auth.service` + `auth.types` + `useAuthStore` → `platform/auth/`
        (incluir RegisterPage/ResetPage/invitation flows como superficie de auth)
  - [ ] **S3 Users** `users.service` + `users.types` + `useUsersStore` → `platform/users/`
  - [ ] **S4 Notificaciones** `notifications.service` + `push.service` + store
  - [ ] **S5 Theme + UI base** (`useThemeStore`, `ToastContainer`, `DataTable`,
        `OverflowMenu`, `AlertProvider`, `useAlert`)
  - [ ] **S6 Utils** `core/utils/*` → `platform/utils/`
  - [ ] **S7 Contratos** `core/types/*` → `platform/contracts/`
  - Gate de la fase: ESLint `no-restricted-imports/globals` sobre `src/platform/**`
    (sin react/react-router/window/document/localStorage) + suite de tests RLS
    por tabla con la matriz admin/teacher/student de la 010.
- [ ] **F4 Capacidades** (scheduling, subscriptions, checkin, billing, reporting,
      calendar) — API pública sin vocabulario de "clase/alumno/estudio".
- [ ] **F5 Mobile real** (transversal a F4): breakpoints 480/768/1200, DataTable
      card <768px, clamp(), dvh, safe-area, touch ≥44px. Gate: flujos críticos a 390px.
- [ ] **F6 Optimización de entrega** — React.lazy por ruta, manualChunks, SW precache.
- [ ] **F7 Versatile como módulo** — primer cambio de esquema del refactor
      (`platform.modules`); proyecto Supabase de staging se crea acá.
- [ ] **F8 Generador de verticales** — scaffold por rubro.
- [ ] **F9 Segundo vertical: gimnasio** — validación de la fábrica.
- [x] **F10 Motor de metadatos** — NO AHORA (decisión del plan).

## Pendiente de re-medición en el arranque de cada fase

- Conteos del plan §3 (LOC, servicios, tablas, coverage, bundle) quedaron viejos
  tras la semana de security-hardening.
- `scripts/verify-db.mjs` (`npm run db:verify`) existe y no estaba en el plan:
  doblarlo al control de drift de F0/F7.

## Evidence log

| Slice | Commit | Verificación |
|---|---|---|
| F0 baseline | `e9e4439` + tag `v1.0` | suite 869/869 |
| F3 S1 | `9dccbaf` (en dev) | 869/869 · tsc · lint · GGA PASSED |
