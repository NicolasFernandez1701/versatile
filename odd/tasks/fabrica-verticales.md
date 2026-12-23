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
  - [x] **S2 Auth** → `platform/auth/` (1f272d3; edge useAuthStore→users
        resuelto en S3)
  - [x] **S3 Users** → `platform/users/` (400402a)
  - [x] **S4 Notificaciones** → `platform/notifications/` (f8799b6; cero edges
        a core; mock muerto de NotificationPanel.test retargeteado)
  - [x] **S5 Theme + UI base** (6dee29f; UI base a platform/ui, theme a platform/theme; app-specific UI queda en src/ui; OverflowMenu quedó en pages — pendiente su move) (`useThemeStore`, `ToastContainer`, `DataTable`,
        `OverflowMenu`, `AlertProvider`, `useAlert`) — decidir con el plan si
        platform/ui puede importar react (los componentes son .tsx) o el gate
        del ESLint los excluye
  - [x] **S6 Utils** → `platform/utils/` (dde26ff; tests siguen a la impl;
        quotaTracker repointeado a platform/db)
  - [x] **S7 Contratos** (a9c941d; 8 tipos + onboarding.types extraído; ledger platform→core en CERO) `core/types/*` → `platform/contracts/` (cierra los
        edges type-only: plans.types, useDateInput, usePasswordStep)
  - Gate de la fase: [x] ESLint purity rule activa (d59a1dd; caza su primera violación en el día: InputChangeEvent estructural en vez de ChangeEvent de react) · [ ] suite de tests RLS por tabla (matriz admin/teacher/student de la 010) — diseño pendiente: corren contra la DB real (integration, read-only) o se simulan
    (sin react/react-router/window/document/localStorage) + suite de tests RLS
    por tabla con la matriz admin/teacher/student de la 010.
  - Ledger F3 (edges abiertos): users.types → plans.types / useDateInput /
    usePasswordStep (type-only); utils/quotaTracker → plans.types (type-only);
    mocks de tests en paths shim (dashboard.service, enrollments.service,
    ClassForm) para retargetear cuando se quiten los shims.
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
| F3 S2 | `1f272d3` | 869/869 · tsc · lint · GGA PASSED |
| F3 S3 | `400402a` | 869/869 · tsc · lint · GGA PASSED |
| F3 S4 | `f8799b6` | 869/869 · tsc · lint · GGA PASSED |
| F3 S6 | `dde26ff` | 869/869 · tsc · lint · GGA PASSED (cache) |
