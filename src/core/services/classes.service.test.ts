import { describe, it, expect, vi, beforeEach } from 'vitest';
import { classesService } from './classes.service';
import type { ClassEntity } from '../types/classes.types';

// ──────────────────────────────────────────────
// 1. Datos de prueba
// ──────────────────────────────────────────────

const STUDIO_ID = 'studio-001';

const mockClasses: ClassEntity[] = [
  {
    id: 'cls-001',
    activity_name: 'Ballet Clásico',
    teacher_id: 'tea-001',
    day_of_week: 1,
    start_time: '10:00',
    end_time: '11:00',
    capacity: 15,
    base_price: 5000,
    teacher_commission_pct: 50,
    is_active: true,
  },
  {
    id: 'cls-002',
    activity_name: 'Hip Hop',
    teacher_id: 'tea-002',
    day_of_week: 3,
    start_time: '18:00',
    end_time: '19:00',
    capacity: 20,
    base_price: 4000,
    teacher_commission_pct: 50,
    is_active: true,
  },
];

const mockEnrollments: unknown[] = [
  {
    id: 'enr-001',
    reservation_date: '2024-06-15',
    attendance_status: 'confirmed',
    profiles: { id: 'stu-001', full_name: 'María García', email: 'maria@test.com', phone: '123456789' },
  },
];

const mockTeachers: unknown[] = [
  { id: 'tea-001', full_name: 'Laura Martínez', email: 'laura@test.com', role: 'teacher' },
];

// ──────────────────────────────────────────────
// 2. Mock de Supabase
// ──────────────────────────────────────────────

const { mockFrom, mockRpc } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock('./supabase', () => ({
  supabase: { from: mockFrom, rpc: mockRpc },
}));

// Mock the auth store so write operations can read current_studio_id
vi.mock('../store/useAuthStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({
      current_studio_id: STUDIO_ID,
      user: { id: 'admin-001' },
    })),
  },
}));

describe('classesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ────────────────────────────────────────────
  // getClasses (filtered by studioId)
  // ────────────────────────────────────────────
  describe('getClassActiveCounts', () => {
    it('debería llamar al RPC get_class_active_counts y normalizar los conteos', async () => {
      mockRpc.mockResolvedValue({
        data: [
          { class_id: 'cls-001', active_count: '3' },
          { class_id: 'cls-002', active_count: 0 },
        ],
        error: null,
      });

      const result = await classesService.getClassActiveCounts(STUDIO_ID);

      expect(mockRpc).toHaveBeenCalledWith('get_class_active_counts', {
        p_studio_id: STUDIO_ID,
      });
      expect(result).toEqual([
        { class_id: 'cls-001', active_count: 3 },
        { class_id: 'cls-002', active_count: 0 },
      ]);
    });

    it('debería propagar el error del RPC', async () => {
      mockRpc.mockResolvedValue({
        data: null,
        error: new Error('Access denied: solo un administrador o profesor del estudio puede ver los conteos de clases'),
      });

      await expect(classesService.getClassActiveCounts(STUDIO_ID)).rejects.toThrow(
        'Access denied: solo un administrador o profesor del estudio puede ver los conteos de clases',
      );
    });
  });

  describe('getClasses', () => {
    it('debería devolver la lista de clases filtradas por studio', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: mockClasses, error: null }),
          })),
        })),
      });

      const result = await classesService.getClasses(STUDIO_ID);

      expect(result).toEqual(mockClasses);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error si Supabase falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: null, error: new Error('Error de conexión') }),
          })),
        })),
      });

      await expect(classesService.getClasses(STUDIO_ID)).rejects.toThrow('Error de conexión');
    });
  });

  // ────────────────────────────────────────────
  // getClassesByTeacher
  // ────────────────────────────────────────────
  describe('getClassesByTeacher', () => {
    it('debería devolver clases filtradas por teacher_id con doble orden', async () => {
      const mockOrderStartTime = vi.fn().mockResolvedValue({ data: mockClasses, error: null });
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              order: mockOrderStartTime,
            })),
          })),
        })),
      });

      const result = await classesService.getClassesByTeacher('tea-001');

      expect(result).toEqual(mockClasses);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({ data: null, error: new Error('Error DB') }),
            })),
          })),
        })),
      });

      await expect(classesService.getClassesByTeacher('tea-999')).rejects.toThrow('Error DB');
    });
  });

  // ────────────────────────────────────────────
  // deleteClass
  // ────────────────────────────────────────────
  describe('deactivateClass', () => {
    // Borrar una clase arrastra en cascada las inscripciones y las comisiones,
    // así que la clase se desactiva en lugar de eliminarse.
    it('debería desactivar la clase sin borrarla', async () => {
      const mockSelect = vi.fn().mockResolvedValue({ data: [{ id: 'cls-001' }], error: null });
      const mockEq = vi.fn(() => ({ select: mockSelect }));
      const mockUpdate = vi.fn(() => ({ eq: mockEq }));
      mockFrom.mockReturnValue({ update: mockUpdate });

      await classesService.deactivateClass('cls-001');

      expect(mockFrom).toHaveBeenCalledWith('classes');
      expect(mockUpdate).toHaveBeenCalledWith({ is_active: false });
      expect(mockEq).toHaveBeenCalledWith('id', 'cls-001');
      expect(mockSelect).toHaveBeenCalledWith('id');
    });

    it('debería lanzar error si la desactivación falla', async () => {
      mockFrom.mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn().mockResolvedValue({ data: null, error: new Error('Error al desactivar') }),
          })),
        })),
      });

      await expect(classesService.deactivateClass('cls-999')).rejects.toThrow('Error al desactivar');
    });

    it('debería lanzar error cuando RLS no actualiza ninguna fila', async () => {
      mockFrom.mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      });

      await expect(classesService.deactivateClass('cls-999')).rejects.toThrow(
        'No se desactivó ninguna clase',
      );
    });
  });

  // ────────────────────────────────────────────
  // getEnrolledStudents
  // ────────────────────────────────────────────
  describe('getEnrolledStudents', () => {
    it('debería devolver inscriptos activos sin filtrar por fecha', async () => {
      const neq = vi.fn().mockResolvedValue({ data: mockEnrollments, error: null });
      const eq = vi.fn(() => ({ neq }));
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({ eq })),
      });

      const result = await classesService.getEnrolledStudents('cls-001');

      expect(result).toEqual(mockEnrollments);
      expect(mockFrom).toHaveBeenCalledWith('enrollments');
      expect(neq).toHaveBeenCalledWith('attendance_status', 'cancelled');
    });

    it('debería filtrar por fecha cuando se provee y excluir cancelados', async () => {
      const neq = vi.fn().mockResolvedValue({ data: mockEnrollments, error: null });
      const mockEqResDate = vi.fn(() => ({ neq }));
      const eq = vi.fn(() => ({ eq: mockEqResDate }));
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({ eq })),
      });

      const result = await classesService.getEnrolledStudents('cls-001', '2024-06-15');

      expect(result).toEqual(mockEnrollments);
      expect(mockEqResDate).toHaveBeenCalledWith('reservation_date', '2024-06-15');
      expect(neq).toHaveBeenCalledWith('attendance_status', 'cancelled');
    });

    it('debería lanzar error si la consulta falla', async () => {
      const neq = vi.fn().mockResolvedValue({ data: null, error: new Error('Error al obtener inscriptos') });
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ neq })),
        })),
      });

      await expect(classesService.getEnrolledStudents('cls-001')).rejects.toThrow('Error al obtener inscriptos');
    });
  });

  // ────────────────────────────────────────────
  // cancelEnrollment
  // ────────────────────────────────────────────
  describe('cancelEnrollment', () => {
    function mockLogicalCancel(data: unknown, error: unknown = null) {
      const select = vi.fn().mockResolvedValue({ data, error });
      const neq = vi.fn(() => ({ select }));
      const eq = vi.fn(() => ({ neq }));
      const update = vi.fn(() => ({ eq }));
      mockFrom.mockReturnValue({ update });
      return { update, eq, neq, select };
    }

    it('debería cancelar lógicamente la inscripción sin borrar la fila', async () => {
      const chain = mockLogicalCancel([{ id: 'enr-001' }]);

      await classesService.cancelEnrollment('enr-001');

      expect(mockFrom).toHaveBeenCalledWith('enrollments');
      expect(chain.update).toHaveBeenCalledWith(
        expect.objectContaining({
          attendance_status: 'cancelled',
          cancelled_by: 'admin-001',
          cancelled_at: expect.any(String),
        }),
      );
      expect(chain.eq).toHaveBeenCalledWith('id', 'enr-001');
      expect(chain.neq).toHaveBeenCalledWith('attendance_status', 'cancelled');
      expect(chain.select).toHaveBeenCalledWith('id');
    });

    it('debería lanzar error si falla', async () => {
      mockLogicalCancel(null, new Error('Error al cancelar'));

      await expect(classesService.cancelEnrollment('enr-999')).rejects.toThrow('Error al cancelar');
    });

    it('debería lanzar error cuando la RLS filtra el update (0 filas afectadas)', async () => {
      mockLogicalCancel([]);

      await expect(classesService.cancelEnrollment('enr-999')).rejects.toThrow(
        'No se canceló ninguna inscripción (permisos insuficientes o ya no existe)',
      );
    });
  });

  // ────────────────────────────────────────────
  // getTeachers
  // ────────────────────────────────────────────
  describe('getTeachers', () => {
    it('debería devolver profesores', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: mockTeachers, error: null }),
        })),
      });

      const result = await classesService.getTeachers();

      expect(result).toEqual(mockTeachers);
      expect(mockFrom).toHaveBeenCalledWith('profiles');
    });

    it('debería lanzar error si falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: null, error: new Error('Error DB') }),
        })),
      });

      await expect(classesService.getTeachers()).rejects.toThrow('Error DB');
    });
  });

  // ────────────────────────────────────────────
  // createClass — injects studio_id from store
  // ────────────────────────────────────────────
  describe('createClass', () => {
    const payload = {
      activity_name: 'Ballet Clásico',
      teacher_id: 'tea-001',
      day_of_week: 1,
      start_time: '10:00',
      end_time: '11:00',
      capacity: 15,
      base_price: 5000,
      teacher_commission_pct: 50,
    };

    it('debería crear una clase con upsert a specialties si tiene activity_name', async () => {
      mockFrom.mockReturnValueOnce({
        upsert: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockResolvedValue({ error: null }),
      });

      await classesService.createClass(payload);

      expect(mockFrom).toHaveBeenNthCalledWith(1, 'specialties');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'classes');
    });

    it('debería crear una clase sin upsert si no tiene activity_name', async () => {
      const payloadWithoutActivity: Partial<typeof payload> = { ...payload };
      delete payloadWithoutActivity.activity_name;

      mockFrom.mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: null }),
      });

      await classesService.createClass(payloadWithoutActivity);

      expect(mockFrom).toHaveBeenCalledTimes(1);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error y no crear la clase si falla el upsert de la especialidad', async () => {
      mockFrom.mockReturnValueOnce({
        upsert: vi.fn().mockResolvedValue({ error: new Error('Error en specialties') }),
      });

      await expect(classesService.createClass(payload)).rejects.toThrow('Error en specialties');

      // The class must not be created when the catalog could not be updated:
      // otherwise the activity never shows up in the specialty list.
      expect(mockFrom).toHaveBeenCalledTimes(1);
      expect(mockFrom).toHaveBeenCalledWith('specialties');
    });

    it('debería lanzar error si el insert falla', async () => {
      mockFrom.mockReturnValueOnce({
        upsert: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockResolvedValue({ error: new Error('Error al crear clase') }),
      });

      await expect(classesService.createClass(payload)).rejects.toThrow('Error al crear clase');
    });

    it('debería lanzar error si no hay studio activo', async () => {
      const { useAuthStore } = await import('../store/useAuthStore');
      vi.mocked(useAuthStore.getState).mockReturnValueOnce({ current_studio_id: null } as ReturnType<typeof useAuthStore.getState>);

      await expect(classesService.createClass(payload)).rejects.toThrow('No active studio');
    });
  });

  // ────────────────────────────────────────────
  // getClassById
  // ────────────────────────────────────────────
  describe('getClassById', () => {
    it('debería devolver una clase por ID', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: mockClasses[0], error: null }),
          })),
        })),
      });

      const result = await classesService.getClassById('cls-001');

      expect(result).toEqual(mockClasses[0]);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error si la clase no existe', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: null, error: new Error('Not found') }),
          })),
        })),
      });

      await expect(classesService.getClassById('cls-999')).rejects.toThrow('Not found');
    });
  });

  // ────────────────────────────────────────────
  // updateClass — injects studio_id from store
  // ────────────────────────────────────────────
  describe('updateClass', () => {
    const payload = {
      activity_name: 'Ballet Avanzado',
      capacity: 20,
    };

    it('debería actualizar una clase con upsert si tiene activity_name', async () => {
      mockFrom.mockReturnValueOnce({
        upsert: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockReturnValueOnce({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        })),
      });

      await classesService.updateClass('cls-001', payload);

      expect(mockFrom).toHaveBeenNthCalledWith(1, 'specialties');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'classes');
    });

    it('debería actualizar sin upsert si no hay activity_name', async () => {
      mockFrom.mockReturnValueOnce({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        })),
      });

      await classesService.updateClass('cls-001', { capacity: 25 });

      expect(mockFrom).toHaveBeenCalledTimes(1);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error si el update falla', async () => {
      mockFrom.mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: new Error('Error al actualizar') }),
        })),
      });

      await expect(classesService.updateClass('cls-001', { capacity: 25 })).rejects.toThrow('Error al actualizar');
    });

    it('debería lanzar error y no actualizar la clase si falla el upsert de la especialidad', async () => {
      mockFrom.mockReturnValueOnce({
        upsert: vi.fn().mockResolvedValue({ error: new Error('Error en specialties') }),
      });

      await expect(classesService.updateClass('cls-001', payload)).rejects.toThrow(
        'Error en specialties',
      );

      expect(mockFrom).toHaveBeenCalledTimes(1);
      expect(mockFrom).toHaveBeenCalledWith('specialties');
    });

    it('debería lanzar error si no hay studio activo', async () => {
      const { useAuthStore } = await import('../store/useAuthStore');
      vi.mocked(useAuthStore.getState).mockReturnValueOnce({ current_studio_id: null } as ReturnType<typeof useAuthStore.getState>);

      await expect(classesService.updateClass('cls-001', payload)).rejects.toThrow('No active studio');
    });
  });

  // ────────────────────────────────────────────
  // createSlots / getClassesByActivity — actividad con N slots
  // ────────────────────────────────────────────
  describe('createSlots', () => {
    const slots = [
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
    ];

    it('debería insertar una fila por slot con activity_name y studio_id inyectados', async () => {
      const mockInsert = vi.fn().mockResolvedValue({ error: null });
      mockFrom.mockReturnValueOnce({ upsert: vi.fn().mockResolvedValue({ error: null }) });
      mockFrom.mockReturnValueOnce({ insert: mockInsert });

      await classesService.createSlots('Stretching', slots);

      expect(mockFrom).toHaveBeenNthCalledWith(1, 'specialties');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'classes');
      expect(mockInsert).toHaveBeenCalledTimes(1);
      const records = mockInsert.mock.calls[0][0];
      expect(records).toHaveLength(2);
      expect(records[0]).toMatchObject({
        activity_name: 'Stretching',
        studio_id: STUDIO_ID,
        day_of_week: 1,
        teacher_id: 'tea-001',
        teacher_commission_pct: 40,
      });
      expect(records[1]).toMatchObject({
        activity_name: 'Stretching',
        studio_id: STUDIO_ID,
        day_of_week: 3,
        teacher_id: 'tea-002',
        teacher_commission_pct: 55,
      });
    });

    it('debería hacer upsert de la especialidad una sola vez para toda la actividad', async () => {
      const mockUpsert = vi.fn().mockResolvedValue({ error: null });
      mockFrom.mockReturnValueOnce({ upsert: mockUpsert });
      mockFrom.mockReturnValueOnce({ insert: vi.fn().mockResolvedValue({ error: null }) });

      await classesService.createSlots('Stretching', slots);

      expect(mockUpsert).toHaveBeenCalledTimes(1);
      expect(mockUpsert).toHaveBeenCalledWith(
        { name: 'Stretching', studio_id: STUDIO_ID },
        { onConflict: 'name,studio_id' },
      );
    });

    it('no debería tocar la base si no hay slots', async () => {
      await classesService.createSlots('Stretching', []);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('debería lanzar error y no insertar si falla el upsert de la especialidad', async () => {
      mockFrom.mockReturnValueOnce({
        upsert: vi.fn().mockResolvedValue({ error: new Error('Error en specialties') }),
      });

      await expect(classesService.createSlots('Stretching', slots)).rejects.toThrow(
        'Error en specialties',
      );
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });

    it('debería lanzar error si falla el insert en lote', async () => {
      mockFrom.mockReturnValueOnce({ upsert: vi.fn().mockResolvedValue({ error: null }) });
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockResolvedValue({ error: new Error('Error al crear clases') }),
      });

      await expect(classesService.createSlots('Stretching', slots)).rejects.toThrow(
        'Error al crear clases',
      );
    });

    it('debería lanzar error si no hay studio activo', async () => {
      const { useAuthStore } = await import('../store/useAuthStore');
      vi.mocked(useAuthStore.getState).mockReturnValueOnce({ current_studio_id: null } as ReturnType<
        typeof useAuthStore.getState
      >);

      await expect(classesService.createSlots('Stretching', slots)).rejects.toThrow('No active studio');
    });
  });

  describe('getClassesByActivity', () => {
    it('debería devolver solo las filas activas de la actividad del studio actual', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                order: vi.fn(() => ({
                  order: vi.fn().mockResolvedValue({ data: mockClasses, error: null }),
                })),
              })),
            })),
          })),
        })),
      });

      const result = await classesService.getClassesByActivity('Ballet Clásico');

      expect(result).toEqual(mockClasses);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error si falla la consulta', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                order: vi.fn(() => ({
                  order: vi.fn().mockResolvedValue({ data: null, error: new Error('Fallo de red') }),
                })),
              })),
            })),
          })),
        })),
      });

      await expect(classesService.getClassesByActivity('Ballet Clásico')).rejects.toThrow('Fallo de red');
    });
  });
});
