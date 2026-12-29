# Multi-slot class form (Opción A completa)

Refactor del formulario de creación/edición de clases del perfil admin para soportar
múltiples slots (día + hora + profesor + comisión) por actividad, con inserción en lote
y edición en bloque por actividad. Sin cambios de esquema: cada slot sigue siendo una
fila de `classes`.

## Specs

- S1: "Cuando creamos una clase, le podemos poner un unico horario y multiples dias.. Pero que pasa si se da la misma clase en distintos dias y cada dia se da en un horario distinto? Nos vemos obligados a crear practicamente la misma clase N cantidad de veces." → El formulario permite definir una actividad con una lista de slots: cada slot tiene su propio día, hora de inicio, hora de fin y profesor.
- S2: "Lo mismo pasa si profesores diferentes dictan la misma actividad.." → Cada slot puede tener un profesor distinto para la misma actividad.
- S3: "no siempre todos los profesores cobraran el mismo % de las clases, por mas que dicten la misma actividad" → La comisión (`teacher_commission_pct`) se define por slot, no por actividad.
- S4: "Me inclino por la version A pero completa. no quiero hacerlo en 2 partes.. Quiero que dejemos todo completo." → Incluye edición en bloque por actividad: renombrar/ajustar campos comunes de todas las filas de una actividad y agregar/quitar slots desde un único lugar.
- S5: Mobile-first: el editor de slots debe ser usable en pantallas angostas (layout responsive, sin overflow horizontal).
- S6: Sin migración de datos: se preserva el modelo actual (1 fila de `classes` = 1 slot semanal con su cupo, precio, profesor, comisión e inscripciones).
- S7: Validación de cliente antes de enviar (regla AGENTS.md): slots sin día/hora/profesor se marcan como inválidos y bloquean el submit; estados de loading deshabilitan botones.

## Tasks

- T1 (S6, S7): Leer y mapear ClassForm.tsx, ClassForm.types.ts, classes.service.ts, ClassCard.tsx, classes.css y tests existentes.
- T2 (S1, S2, S3, S7): Rediseñar el modelo interno del formulario: actividad + lista de slots con día/hora/profesor/comisión por slot; validación por slot.
- T3 (S1, S2): Servicio: creación en lote (una fila por slot) y actualización en lote para edición.
- T4 (S1, S2, S3, S5): UI del formulario multi-slot: agregar/eliminar/duplicar slot, selector de profesor y comisión por slot, responsive.
- T5 (S4): Edición en bloque por actividad: agrupar filas por activity_name y permitir renombrar/ajustar campos comunes y agregar/quitar slots.
- T6 (S1-S7): Tests: RED→GREEN para el nuevo modelo del formulario y el servicio en lote; actualizar tests existentes de ClassForm y classes.service.
- T7 (S1-S7): Suite completa verde + verificación manual del flujo responsive.

## Log

- L1: "Sobre el perfil de admin, note algo que podemos mejorar. Cuando creamos una clase, le podemos poner un unico horario y multiples dias.. Pero que pasa si se da la misma clase en distintos dias y cada dia se da en un horario distinto? Nos vemos obligados a crear practicamente la misma clase N cantidad de veces. Lo mismo pasa si profesores diferentes dictan la misma actividad.. Que propones para optimizar esto?"
- L2: Elección del usuario: "Me inclino por la version A pero completa. no quiero hacerlo en 2 partes.. Quiero que dejemos todo completo. Otro factor a tener en cuenta es que no siempre todos los profesores cobraran el mismo % de las clases, por mas que dicten la misma actividad" → Opción A completa: multi-slot + edición en bloque + comisión por slot.
- L3 (cierre): Implementado. Diseño final: capacidad y precio son campos compartidos (se escriben en todas las filas al guardar); día, horas, profesora y comisión son por slot. `createClasses` reemplazado por `classesService.createSlots` (lote) y `getClassesByActivity` (filas activas de una actividad). Quitar un slot en edición = `deactivateClass` (nunca delete: el historial de inscripciones/comisiones cascada en delete). Editar desde una card abre el editor de la actividad completa. Validación por slot con mensaje que indica el número de horario; bloqueo de día+hora duplicados. Tests: 1000 passed / 100 files, tsc --noEmit limpio. Commits: pendiente decisión del usuario (no se pidió commit).
