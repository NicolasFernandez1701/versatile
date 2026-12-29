import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useClassForm } from './useClassForm';
import type { ClassEntity } from '@/core/types/classes.types';
import type { Specialty } from '@/core/types/users.types';

const mockGetSpecialties = vi.hoisted(() => vi.fn());
const mockCreateSlots = vi.hoisted(() => vi.fn());
const mockUpdateClass = vi.hoisted(() => vi.fn());
const mockDeactivateClass = vi.hoisted(() => vi.fn());
const mockGetClassesByActivity = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());
const mockOnSuccess = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    getSpecialties: mockGetSpecialties,
  },
  classesService: {
    createSlots: mockCreateSlots,
    updateClass: mockUpdateClass,
    deactivateClass: mockDeactivateClass,
    getClassesByActivity: mockGetClassesByActivity,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showError: mockShowError, showSuccess: mockShowSuccess }),
}));

const mockSpecialties: Specialty[] = [
  { id: 'sp-001', name: 'Yoga' },
  { id: 'sp-002', name: 'Funcional' },
];

const baseClass: Partial<ClassEntity> = {
  id: 'cls-001',
  activity_name: 'Yoga',
  teacher_id: 'tea-001',
  day_of_week: 2,
  start_time: '09:00',
  end_time: '10:00',
  capacity: 20,
  base_price: 6000,
  teacher_commission_pct: 40,
};

describe('useClassForm (multi-slot)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSpecialties.mockResolvedValue(mockSpecialties);
    mockCreateSlots.mockResolvedValue(undefined);
    mockUpdateClass.mockResolvedValue(undefined);
    mockDeactivateClass.mockResolvedValue(undefined);
    mockGetClassesByActivity.mockResolvedValue([]);
  });

  describe('estado inicial', () => {
    it('inicializa con un slot vacío en modo creación', async () => {
      const { result } = renderHook(() => useClassForm());

      expect(result.current.activityName).toBe('');
      expect(result.current.slots).toHaveLength(1);
      expect(result.current.slots[0]).toMatchObject({
        day_of_week: 1,
        start_time: '18:00',
        end_time: '19:00',
        teacher_id: '',
        teacher_commission_pct: 50,
      });
      expect(result.current.maxCapacity).toBe(15);
      expect(result.current.basePrice).toBe(5000);
      expect(result.current.slotsLoading).toBe(false);

      await waitFor(() => expect(result.current.specialties).toEqual(mockSpecialties));
    });

    it('inicializa desde initialData en modo edición', async () => {
      const { result } = renderHook(() => useClassForm({ initialData: baseClass }));

      expect(result.current.activityName).toBe('Yoga');
      expect(result.current.slots).toHaveLength(1);
      expect(result.current.slots[0]).toMatchObject({
        id: 'cls-001',
        day_of_week: 2,
        start_time: '09:00',
        end_time: '10:00',
        teacher_id: 'tea-001',
        teacher_commission_pct: 40,
      });
      expect(result.current.maxCapacity).toBe(20);
      expect(result.current.basePrice).toBe(6000);

      await waitFor(() => expect(result.current.specialties).toEqual(mockSpecialties));
    });

    it('carga todos los slots de la actividad en modo edición (edición en bloque)', async () => {
      mockGetClassesByActivity.mockResolvedValue([
        baseClass,
        {
          ...baseClass,
          id: 'cls-002',
          day_of_week: 4,
          start_time: '19:30',
          end_time: '20:30',
          teacher_id: 'tea-002',
          teacher_commission_pct: 35,
        },
      ] as ClassEntity[]);

      const { result } = renderHook(() => useClassForm({ initialData: baseClass }));

      await waitFor(() => {
        expect(result.current.slots).toHaveLength(2);
      });

      expect(mockGetClassesByActivity).toHaveBeenCalledWith('Yoga');
      expect(result.current.slots[1]).toMatchObject({
        id: 'cls-002',
        day_of_week: 4,
        teacher_id: 'tea-002',
        teacher_commission_pct: 35,
      });
      expect(result.current.slotsLoading).toBe(false);
    });
  });

  describe('manejo de slots', () => {
    it('updateSlot actualiza solo el slot indicado', () => {
      const { result } = renderHook(() => useClassForm());

      const key = result.current.slots[0].key;
      act(() => {
        result.current.addSlot();
      });

      act(() => {
        result.current.updateSlot(key, { day_of_week: 3, start_time: '08:00' });
      });

      expect(result.current.slots[0]).toMatchObject({ day_of_week: 3, start_time: '08:00' });
      expect(result.current.slots[1].day_of_week).toBe(1);
    });

    it('addSlot agrega un slot con valores por defecto', () => {
      const { result } = renderHook(() => useClassForm());

      act(() => {
        result.current.addSlot();
      });

      expect(result.current.slots).toHaveLength(2);
      expect(result.current.slots[1].key).not.toBe(result.current.slots[0].key);
      expect(result.current.slots[1].teacher_id).toBe('');
    });

    it('duplicateSlot copia los valores del slot origen', () => {
      const { result } = renderHook(() => useClassForm());

      const key = result.current.slots[0].key;
      act(() => {
        result.current.updateSlot(key, {
          day_of_week: 5,
          start_time: '10:00',
          end_time: '11:30',
          teacher_id: 'tea-003',
          teacher_commission_pct: 30,
        });
      });

      act(() => {
        result.current.duplicateSlot(key);
      });

      expect(result.current.slots).toHaveLength(2);
      expect(result.current.slots[1]).toMatchObject({
        day_of_week: 5,
        start_time: '10:00',
        end_time: '11:30',
        teacher_id: 'tea-003',
        teacher_commission_pct: 30,
      });
      // La copia es un slot nuevo: nunca hereda el id de la fila original.
      expect(result.current.slots[1].id).toBeUndefined();
      expect(result.current.slots[1].key).not.toBe(result.current.slots[0].key);
    });

    it('removeSlot elimina el slot indicado', () => {
      const { result } = renderHook(() => useClassForm());

      const key = result.current.slots[0].key;
      act(() => {
        result.current.addSlot();
      });
      act(() => {
        result.current.removeSlot(key);
      });

      expect(result.current.slots).toHaveLength(1);
      expect(result.current.slots[0].key).not.toBe(key);
    });

    it('removeSlot en modo edición elimina también el id (el slot quitado se desactiva al guardar)', async () => {
      mockGetClassesByActivity.mockResolvedValue([
        baseClass,
        { ...baseClass, id: 'cls-002', day_of_week: 4 } as ClassEntity,
      ]);
      const { result } = renderHook(() => useClassForm({ initialData: baseClass }));

      await waitFor(() => expect(result.current.slots).toHaveLength(2));
      const key = result.current.slots[0].key;
      act(() => {
        result.current.removeSlot(key);
      });

      expect(result.current.slots).toHaveLength(1);
      expect(result.current.slots[0].id).toBe('cls-002');
    });
  });

  describe('validación (S7)', () => {
    it('bloquea submit sin actividad', async () => {
      const { result } = renderHook(() => useClassForm());

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateSlots).not.toHaveBeenCalled();
      expect(result.current.error).toBe('Selecciona una actividad.');
    });

    it('bloquea submit sin profesor en un slot', async () => {
      const { result } = renderHook(() => useClassForm({ onSuccess: mockOnSuccess }));

      act(() => {
        result.current.setActivityName('Pilates');
      });
      // Slot por defecto sin profesor

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateSlots).not.toHaveBeenCalled();
      expect(result.current.error).toBe('El horario 1 no tiene profesora asignada.');
    });

    it('bloquea submit con rango horario inválido indicando el slot', async () => {
      const { result } = renderHook(() => useClassForm());

      act(() => {
        result.current.setActivityName('Pilates');
        result.current.updateSlot(result.current.slots[0].key, {
          teacher_id: 'tea-001',
          start_time: '10:00',
          end_time: '09:00',
        });
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateSlots).not.toHaveBeenCalled();
      expect(result.current.error).toContain('Horario 1');
      expect(result.current.error).toContain('fin');
    });

    it('bloquea submit con dos slots de mismo día y hora de inicio', async () => {
      const { result } = renderHook(() => useClassForm());

      act(() => {
        result.current.setActivityName('Pilates');
        result.current.updateSlot(result.current.slots[0].key, {
          teacher_id: 'tea-001',
          day_of_week: 1,
          start_time: '10:00',
          end_time: '11:00',
        });
      });
      act(() => {
        result.current.addSlot();
      });
      act(() => {
        result.current.updateSlot(result.current.slots[1].key, {
          teacher_id: 'tea-002',
          day_of_week: 1,
          start_time: '10:00',
          end_time: '12:00',
        });
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateSlots).not.toHaveBeenCalled();
      expect(result.current.error).toContain('mismo día y hora');
    });

    it('bloquea submit con comisión fuera de rango en un slot', async () => {
      const { result } = renderHook(() => useClassForm());

      act(() => {
        result.current.setActivityName('Pilates');
        result.current.updateSlot(result.current.slots[0].key, {
          teacher_id: 'tea-001',
          teacher_commission_pct: 120,
        });
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateSlots).not.toHaveBeenCalled();
      expect(result.current.error).toContain('comisión');
    });
  });

  describe('creación en lote (S1, S2, S3)', () => {
    it('crea una fila por slot con profesor y comisión propios', async () => {
      const { result } = renderHook(() => useClassForm({ onSuccess: mockOnSuccess }));

      act(() => {
        result.current.setActivityName('Stretching');
        result.current.setMaxCapacity(12);
        result.current.setBasePrice(5500);
        result.current.updateSlot(result.current.slots[0].key, {
          day_of_week: 1,
          start_time: '18:30',
          end_time: '19:30',
          teacher_id: 'tea-001',
          teacher_commission_pct: 40,
        });
      });
      act(() => {
        result.current.addSlot();
      });
      act(() => {
        result.current.updateSlot(result.current.slots[1].key, {
          day_of_week: 3,
          start_time: '09:00',
          end_time: '10:00',
          teacher_id: 'tea-002',
          teacher_commission_pct: 55,
        });
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateSlots).toHaveBeenCalledTimes(1);
      expect(mockCreateSlots).toHaveBeenCalledWith('Stretching', [
        {
          day_of_week: 1,
          start_time: '18:30',
          end_time: '19:30',
          teacher_id: 'tea-001',
          capacity: 12,
          base_price: 5500,
          teacher_commission_pct: 40,
        },
        {
          day_of_week: 3,
          start_time: '09:00',
          end_time: '10:00',
          teacher_id: 'tea-002',
          capacity: 12,
          base_price: 5500,
          teacher_commission_pct: 55,
        },
      ]);
      expect(mockUpdateClass).not.toHaveBeenCalled();
      expect(mockShowSuccess).toHaveBeenCalledWith('2 clases creadas con éxito.');
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
    });
  });

  describe('edición en bloque (S4)', () => {
    it('actualiza los slots existentes, inserta los nuevos y desactiva los quitados', async () => {
      mockGetClassesByActivity.mockResolvedValue([
        baseClass,
        { ...baseClass, id: 'cls-002', day_of_week: 4, start_time: '19:00', end_time: '20:00' } as ClassEntity,
      ]);
      const { result } = renderHook(() =>
        useClassForm({ initialData: baseClass, onSuccess: mockOnSuccess }),
      );

      await waitFor(() => expect(result.current.slots).toHaveLength(2));

      act(() => {
        // Rename + adjust shared fields: applies to every row
        result.current.setActivityName('Yoga Avanzado');
        result.current.setMaxCapacity(30);
        // Modify existing slot cls-001
        result.current.updateSlot(result.current.slots[0].key, { start_time: '08:00' });
      });
      act(() => {
        // Remove cls-002, add a brand new slot
        result.current.removeSlot(result.current.slots[1].key);
        result.current.addSlot();
      });
      act(() => {
        result.current.updateSlot(result.current.slots[1].key, {
          day_of_week: 5,
          start_time: '10:00',
          end_time: '11:00',
          teacher_id: 'tea-002',
        });
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      // Updated existing row keeps its id and gets the new shared fields
      expect(mockUpdateClass).toHaveBeenCalledWith(
        'cls-001',
        expect.objectContaining({
          activity_name: 'Yoga Avanzado',
          start_time: '08:00',
          capacity: 30,
        }),
      );
      // Removed row is deactivated, never hard-deleted
      expect(mockDeactivateClass).toHaveBeenCalledWith('cls-002');
      // New slot goes in as a fresh row; the service injects activity_name
      expect(mockCreateSlots).toHaveBeenCalledWith('Yoga Avanzado', [
        expect.objectContaining({
          day_of_week: 5,
          teacher_id: 'tea-002',
        }),
      ]);
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('si falla una de las operaciones informa el error y corta', async () => {
      mockGetClassesByActivity.mockResolvedValue([baseClass]);
      mockUpdateClass.mockRejectedValueOnce(new Error('RLS bloqueó la actualización'));
      const { result } = renderHook(() => useClassForm({ initialData: baseClass }));

      await waitFor(() => expect(result.current.slots).toHaveLength(1));

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(result.current.error).toBe('RLS bloqueó la actualización');
      expect(mockOnSuccess).not.toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
    });
  });

  describe('comportamientos conservados', () => {
    it('carga specialties al montar', async () => {
      const { result } = renderHook(() => useClassForm());

      await waitFor(() => expect(result.current.specialties).toEqual(mockSpecialties));
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    it('conserva la edición del usuario aunque el padre re-renderice con otra initialData', async () => {
      const { result, rerender } = renderHook(
        ({ initialData }: { initialData?: Partial<ClassEntity> }) => useClassForm({ initialData }),
        { initialProps: { initialData: baseClass } },
      );

      await waitFor(() => expect(result.current.slotsLoading).toBe(false));

      act(() => {
        result.current.setActivityName('Clase Editada');
      });
      expect(result.current.activityName).toBe('Clase Editada');

      const otherClass: Partial<ClassEntity> = {
        ...baseClass,
        id: 'cls-002',
        activity_name: 'Pilates',
        teacher_id: 'tea-002',
      };
      rerender({ initialData: otherClass });

      expect(result.current.activityName).toBe('Clase Editada');
      expect(result.current.slots[0].teacher_id).toBe('tea-001');
    });

    it('reset vuelve al estado de initialData', async () => {
      const { result } = renderHook(() => useClassForm({ initialData: baseClass }));

      await waitFor(() => expect(result.current.slotsLoading).toBe(false));

      act(() => {
        result.current.setActivityName('Otra');
        result.current.addSlot();
        result.current.reset();
      });

      expect(result.current.activityName).toBe('Yoga');
      expect(result.current.slots).toHaveLength(1);
      expect(result.current.slots[0].id).toBe('cls-001');
      expect(result.current.error).toBe('');
    });

    it('surfacea errores del servicio y corta el loading', async () => {
      mockCreateSlots.mockRejectedValueOnce(new Error('Duplicate activity'));
      const { result } = renderHook(() => useClassForm());

      act(() => {
        result.current.setActivityName('Yoga');
        result.current.updateSlot(result.current.slots[0].key, { teacher_id: 'tea-001' });
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(result.current.error).toBe('Duplicate activity');
      expect(mockShowError).toHaveBeenCalledWith('Error: Duplicate activity');
      expect(result.current.loading).toBe(false);
    });
  });
});
