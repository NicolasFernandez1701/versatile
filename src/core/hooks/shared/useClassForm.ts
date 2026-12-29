import { useState, useEffect, useCallback, useRef } from 'react';
import { usersService, classesService } from '@/core/services';
import { useAlert } from '@/ui/useAlert';
import { isTimeRangeValid } from '@/core/utils/validation';
import type { ClassEntity, ClassSlotInsert } from '@/core/types/classes.types';
import type { Specialty } from '@/core/types/users.types';
import type {
  ClassSlotDraft,
  UseClassFormOptions,
  UseClassFormResult,
} from './useClassForm.types';

let slotKeyCounter = 0;
const nextSlotKey = (): string => {
  slotKeyCounter += 1;
  return `slot-${slotKeyCounter}-${Math.random().toString(36).slice(2, 8)}`;
};

function makeSlot(overrides: Partial<ClassSlotDraft> = {}): ClassSlotDraft {
  return {
    key: nextSlotKey(),
    day_of_week: 1,
    start_time: '18:00',
    end_time: '19:00',
    teacher_id: '',
    teacher_commission_pct: 50,
    ...overrides,
  };
}

function slotToInsert(slot: ClassSlotDraft, capacity: number, basePrice: number): ClassSlotInsert {
  return {
    day_of_week: slot.day_of_week,
    start_time: slot.start_time,
    end_time: slot.end_time,
    teacher_id: slot.teacher_id,
    capacity,
    base_price: basePrice,
    teacher_commission_pct: slot.teacher_commission_pct,
  };
}

function rowToSlot(row: ClassEntity): ClassSlotDraft {
  return makeSlot({
    id: row.id,
    day_of_week: row.day_of_week,
    start_time: row.start_time,
    end_time: row.end_time,
    teacher_id: row.teacher_id,
    teacher_commission_pct: row.teacher_commission_pct,
  });
}

/** Preload slot values from any initialData shape (with or without an id). */
function slotFromInitial(initialData: Partial<ClassEntity>): ClassSlotDraft {
  return makeSlot({
    id: initialData.id,
    day_of_week: initialData.day_of_week ?? 1,
    start_time: initialData.start_time || '18:00',
    end_time: initialData.end_time || '19:00',
    teacher_id: initialData.teacher_id || '',
    teacher_commission_pct: initialData.teacher_commission_pct ?? 50,
  });
}

export function useClassForm({ initialData, onSuccess }: UseClassFormOptions = {}): UseClassFormResult {
  const { showError, showSuccess } = useAlert();

  const [activityName, setActivityNameState] = useState(initialData?.activity_name || '');
  const [slots, setSlots] = useState<ClassSlotDraft[]>(() =>
    initialData?.day_of_week != null ? [slotFromInitial(initialData)] : [makeSlot()],
  );
  const [maxCapacity, setMaxCapacity] = useState(initialData?.capacity || 15);
  const [basePrice, setBasePrice] = useState(initialData?.base_price || 5000);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [loading, setLoading] = useState(false);
  // Starts true in edit mode (the activity's rows are about to be fetched);
  // the mount effect below clears it when the fetch settles.
  const [slotsLoading, setSlotsLoading] = useState(
    Boolean(initialData?.id && initialData.activity_name),
  );
  const [error, setError] = useState('');

  // Rows this activity had when the editor opened (edit mode). The final
  // diff is computed against these: rows missing from `slots` are
  // deactivated on save, never hard-deleted.
  const initialRowsRef = useRef<ClassEntity[]>(initialData?.id ? [initialData as ClassEntity] : []);

  // Fetch every active row of this activity once on mount so the editor
  // shows the whole activity (multi-slot bulk edit). Mount-only on purpose:
  // the parent remounts the form per open, and a live refetch would wipe
  // the user's in-progress edits on parent rerenders.
  useEffect(() => {
    if (!initialData?.id || !initialData.activity_name) return;
    let mounted = true;
    classesService
      .getClassesByActivity(initialData.activity_name)
      .then((rows) => {
        if (!mounted) return;
        if (rows.length > 0) {
          initialRowsRef.current = rows;
          setSlots(rows.map(rowToSlot));
        }
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        // Non-fatal: the editor stays usable with just the passed row.
        console.warn('No se pudieron cargar los demás horarios de la actividad:', err);
      })
      .finally(() => {
        if (mounted) setSlotsLoading(false);
      });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let mounted = true;
    usersService
      .getSpecialties()
      .then((data) => {
        if (mounted) setSpecialties(data);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const message = err instanceof Error ? err.message : 'Error cargando especialidades';
        setError(message);
        showError(`Error: ${message}`);
      });
    return () => {
      mounted = false;
    };
  }, [showError]);

  const reset = useCallback(() => {
    setActivityNameState(initialData?.activity_name || '');
    setSlots(initialData?.day_of_week != null ? [slotFromInitial(initialData)] : [makeSlot()]);
    initialRowsRef.current = initialData?.id ? [initialData as ClassEntity] : [];
    setMaxCapacity(initialData?.capacity || 15);
    setBasePrice(initialData?.base_price || 5000);
    setError('');
  }, [initialData]);

  const setActivityName = useCallback((value: string) => {
    setActivityNameState(value);
  }, []);

  const updateSlot = useCallback(
    (key: string, patch: Partial<Omit<ClassSlotDraft, 'key' | 'id'>>) => {
      setSlots((prev) => prev.map((slot) => (slot.key === key ? { ...slot, ...patch } : slot)));
    },
    [],
  );

  const addSlot = useCallback(() => {
    setSlots((prev) => [...prev, makeSlot()]);
  }, []);

  const duplicateSlot = useCallback((key: string) => {
    setSlots((prev) => {
      const index = prev.findIndex((slot) => slot.key === key);
      if (index === -1) return prev;
      // A copy is a brand-new slot: fresh key and never the original row id.
      const copy = makeSlot({ ...prev[index], key: nextSlotKey(), id: undefined });
      return [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)];
    });
  }, []);

  const removeSlot = useCallback((key: string) => {
    setSlots((prev) => prev.filter((slot) => slot.key !== key));
  }, []);

  const validateSlots = useCallback((currentSlots: ClassSlotDraft[]): string | null => {
    if (currentSlots.length === 0) {
      return 'Agrega al menos un horario.';
    }
    for (let i = 0; i < currentSlots.length; i += 1) {
      const slot = currentSlots[i];
      if (!slot.teacher_id) {
        return `El horario ${i + 1} no tiene profesora asignada.`;
      }
      if (!isTimeRangeValid(slot.start_time, slot.end_time)) {
        return `Horario ${i + 1}: la hora de fin debe ser posterior a la de inicio.`;
      }
      if (
        !Number.isFinite(slot.teacher_commission_pct) ||
        slot.teacher_commission_pct < 0 ||
        slot.teacher_commission_pct > 100
      ) {
        return `El horario ${i + 1} tiene una comisión fuera del rango 0-100.`;
      }
    }
    const seenDayTime = new Set<string>();
    for (const slot of currentSlots) {
      const signature = `${slot.day_of_week}-${slot.start_time}`;
      if (seenDayTime.has(signature)) {
        return 'No puede haber dos horarios con el mismo día y hora de inicio.';
      }
      seenDayTime.add(signature);
    }
    return null;
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');

    if (!activityName.trim()) {
      const message = 'Selecciona una actividad.';
      setError(message);
      showError(`Error: ${message}`);
      return;
    }
    if (!Number.isFinite(maxCapacity) || maxCapacity < 1) {
      const message = 'La capacidad debe ser mayor a 0.';
      setError(message);
      showError(`Error: ${message}`);
      return;
    }
    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      const message = 'El precio de la clase suelta debe ser mayor a 0.';
      setError(message);
      showError(`Error: ${message}`);
      return;
    }
    const slotError = validateSlots(slots);
    if (slotError) {
      setError(slotError);
      showError(`Error: ${slotError}`);
      return;
    }

    setLoading(true);
    try {
      const isEdit = Boolean(initialData?.id);
      if (isEdit) {
        const existingIds = new Set(initialRowsRef.current.map((row) => row.id));
        const keptIds = new Set(
          slots.filter((slot) => slot.id).map((slot) => slot.id as string),
        );
        const removed = [...existingIds].filter((id) => !keptIds.has(id));
        const freshSlots = slots.filter((slot) => !slot.id);
        const updates = slots.filter((slot) => slot.id);

        for (const slot of updates) {
          await classesService.updateClass(slot.id as string, {
            activity_name: activityName,
            day_of_week: slot.day_of_week,
            start_time: slot.start_time,
            end_time: slot.end_time,
            teacher_id: slot.teacher_id,
            capacity: maxCapacity,
            base_price: basePrice,
            teacher_commission_pct: slot.teacher_commission_pct,
          });
        }

        for (const id of removed) {
          await classesService.deactivateClass(id);
        }

        if (freshSlots.length > 0) {
          await classesService.createSlots(
            activityName,
            freshSlots.map((slot) => slotToInsert(slot, maxCapacity, basePrice)),
          );
        }

        showSuccess('Clase actualizada con éxito.');
      } else {
        await classesService.createSlots(
          activityName,
          slots.map((slot) => slotToInsert(slot, maxCapacity, basePrice)),
        );
        showSuccess(
          slots.length === 1
            ? 'Clase creada con éxito.'
            : `${slots.length} clases creadas con éxito.`,
        );
      }
      onSuccess?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      setError(message);
      showError(`Error: ${message}`);
    } finally {
      setLoading(false);
    }
  }, [
    activityName,
    slots,
    maxCapacity,
    basePrice,
    initialData,
    onSuccess,
    showError,
    showSuccess,
    validateSlots,
  ]);

  return {
    activityName,
    slots,
    maxCapacity,
    basePrice,
    specialties,
    loading,
    slotsLoading,
    error,
    setActivityName,
    setMaxCapacity,
    setBasePrice,
    updateSlot,
    addSlot,
    duplicateSlot,
    removeSlot,
    reset,
    handleSubmit,
  };
}
