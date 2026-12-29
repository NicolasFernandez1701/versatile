import { describe, it, expect, vi, beforeEach } from 'vitest';
import { dashboardService } from './dashboard.service';

// ──────────────────────────────────────────────
// 1. Datos de prueba
// ──────────────────────────────────────────────

const STUDIO_ID = 'studio-001';

// `getStudentDashboardData` compares `plan_expiration_date` against the current UTC day,
// so hardcoded calendar literals make this suite expire on its own. Derive the fixture
// dates from the run date instead, relative to the same UTC day the service uses.
function isoDateOffsetFromToday(days: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days))
    .toISOString()
    .split('T')[0];
}

const FUTURE_PLAN_EXPIRATION = isoDateOffsetFromToday(30);
const EXPIRED_PLAN_EXPIRATION = isoDateOffsetFromToday(-30);

const mockFinancialData = {
  monthlyTotal: '250000',
  annualTotal: '3000000',
  monthlyByPlan: { 'Plan Mensual': '150000', 'Plan Premium': '100000' },
  annualByPlan: { 'Plan Mensual': '1800000', 'Plan Premium': '1200000' },
};

const mockFinancialDataParsed = {
  monthlyTotal: 250000,
  annualTotal: 3000000,
  monthlyByPlan: { 'Plan Mensual': 150000, 'Plan Premium': 100000 },
  annualByPlan: { 'Plan Mensual': 1800000, 'Plan Premium': 1200000 },
};

const mockTodayClasses: unknown[] = [
  {
    id: 'cls-001',
    activity_name: 'Ballet',
    day_of_week: new Date().getDay(),
    start_time: '10:00',
    end_time: '11:00',
    teacher_id: 'tea-001',
    capacity: 15,
    base_price: 5000,
    teacher_commission_pct: 50,
    is_active: true,
    profiles: { full_name: 'Laura Martínez' },
  },
];

const mockActivePlan = {
  plan_id: 'plan-001',
  plan_details: 'Plan Mensual',
  expiration_date: '2024-07-01',
};

const mockNextClass = {
  reservation_date: '2024-06-20',
  classes: { activity_name: 'Ballet', start_time: '10:00', end_time: '11:00' },
};

const mockProfileWithPlan = {
  plan_id: 'plan-001',
  plan_expiration_date: FUTURE_PLAN_EXPIRATION,
  plans: { name: 'Plan Mensual' },
};

const mockProfileWithExpiredPlan = {
  plan_id: 'plan-001',
  plan_expiration_date: EXPIRED_PLAN_EXPIRATION,
  plans: { name: 'Plan Mensual' },
};

// ──────────────────────────────────────────────
// 2. Mock de Supabase (from + rpc)
// ──────────────────────────────────────────────

const { mockFrom, mockRpc } = vi.hoisted(() => {
  const mockRpc = vi.fn();
  const mockFrom = vi.fn();
  return { mockFrom, mockRpc };
});

const { mockGetRemainingQuota } = vi.hoisted(() => ({
  mockGetRemainingQuota: vi.fn(),
}));

vi.mock('./supabase', () => ({
  supabase: {
    from: mockFrom,
    rpc: mockRpc,
  },
}));

vi.mock('../utils/quotaTracker', () => ({
  getRemainingQuota: mockGetRemainingQuota,
}));

describe('dashboardService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetRemainingQuota.mockReset();
  });

  // ────────────────────────────────────────────
  // getDashboardStats — now requires studioId
  // ────────────────────────────────────────────
  describe('getDashboardStats', () => {
    it('debería devolver estadísticas del studio con ambos contadores', async () => {
      // students: .eq('role').eq('studio_id')
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: 25, error: null }),
          })),
        })),
      });
      // classes: .eq('is_active').eq('studio_id')
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: 10, error: null }),
          })),
        })),
      });

      const result = await dashboardService.getDashboardStats(STUDIO_ID);

      expect(result).toEqual({ totalStudents: 25, activeClasses: 10 });
      expect(mockFrom).toHaveBeenNthCalledWith(1, 'profiles');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'classes');
    });

    it('debería usar 0 como fallback si count es null', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: null, error: null }),
          })),
        })),
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: null, error: null }),
          })),
        })),
      });

      const result = await dashboardService.getDashboardStats(STUDIO_ID);

      expect(result).toEqual({ totalStudents: 0, activeClasses: 0 });
    });

    it('debería lanzar error si la query de students falla', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: null, error: new Error('Error DB students') }),
          })),
        })),
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
          })),
        })),
      });

      await expect(dashboardService.getDashboardStats(STUDIO_ID)).rejects.toThrow('Error DB students');
    });

    it('debería lanzar error si la query de classes falla', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: 25, error: null }),
          })),
        })),
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ count: null, error: new Error('Error DB classes') }),
          })),
        })),
      });

      await expect(dashboardService.getDashboardStats(STUDIO_ID)).rejects.toThrow('Error DB classes');
    });
  });

  // ────────────────────────────────────────────
  // getFinancialBalance — now passes p_studio_id
  // ────────────────────────────────────────────
  describe('getFinancialBalance', () => {
    it('debería obtener y parsear el balance financiero con p_studio_id', async () => {
      mockRpc.mockResolvedValue({ data: mockFinancialData, error: null });

      const result = await dashboardService.getFinancialBalance(STUDIO_ID);

      expect(result).toEqual(mockFinancialDataParsed);
      expect(mockRpc).toHaveBeenCalledWith('get_financial_balance', {
        query_year: new Date().getFullYear(),
        query_month: new Date().getMonth() + 1,
        p_studio_id: STUDIO_ID,
      });
    });

    it('debería convertir valores string a number correctamente', async () => {
      mockRpc.mockResolvedValue({ data: mockFinancialData, error: null });

      const result = await dashboardService.getFinancialBalance(STUDIO_ID);

      expect(typeof result.monthlyTotal).toBe('number');
      expect(typeof result.annualTotal).toBe('number');
      expect(typeof result.monthlyByPlan['Plan Mensual']).toBe('number');
      expect(typeof result.annualByPlan['Plan Mensual']).toBe('number');
    });

    it('debería usar 0 si los campos son null/undefined', async () => {
      mockRpc.mockResolvedValue({
        data: { monthlyTotal: null, annualTotal: null, monthlyByPlan: null, annualByPlan: null },
        error: null,
      });

      const result = await dashboardService.getFinancialBalance(STUDIO_ID);

      expect(result).toEqual({
        monthlyTotal: 0,
        annualTotal: 0,
        monthlyByPlan: {},
        annualByPlan: {},
      });
    });

    it('debería lanzar error si el RPC falla', async () => {
      mockRpc.mockResolvedValue({ data: null, error: new Error('Error RPC') });

      await expect(dashboardService.getFinancialBalance(STUDIO_ID)).rejects.toThrow('Error RPC');
    });
  });

  // ────────────────────────────────────────────
  // getTodayClasses
  // ────────────────────────────────────────────
  describe('getTodayClasses', () => {
    it('debería devolver las clases del día actual', async () => {
      const mockOrder = vi.fn().mockResolvedValue({ data: mockTodayClasses, error: null });

      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: mockOrder,
            })),
          })),
        })),
      });

      const result = await dashboardService.getTodayClasses();

      expect(result).toEqual(mockTodayClasses);
      expect(mockFrom).toHaveBeenCalledWith('classes');
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({ data: null, error: new Error('Error al obtener clases') }),
            })),
          })),
        })),
      });

      await expect(dashboardService.getTodayClasses()).rejects.toThrow('Error al obtener clases');
    });
  });

  // ────────────────────────────────────────────
  // getStudentDashboardData (Promise.all con queries complejas)
  // ────────────────────────────────────────────
  describe('getStudentDashboardData', () => {
    const studentId = 'stu-001';

    it('debería devolver el plan activo y la próxima clase', async () => {
      const mockPaymentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [mockActivePlan], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: mockPaymentsOrder,
            })),
          })),
        })),
      });

      const mockEnrollmentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [mockNextClass], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: mockEnrollmentsOrder,
              })),
            })),
          })),
        })),
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      });

      const result = await dashboardService.getStudentDashboardData(studentId);

      expect(result).toEqual({
        activePlan: mockActivePlan,
        nextClass: mockNextClass,
      });
      expect(mockFrom).toHaveBeenNthCalledWith(1, 'payments');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'enrollments');
      expect(mockFrom).toHaveBeenNthCalledWith(3, 'profiles');
    });

    it('debería devolver null si no hay plan activo ni próxima clase', async () => {
      const mockPaymentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: mockPaymentsOrder,
            })),
          })),
        })),
      });

      const mockEnrollmentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: mockEnrollmentsOrder,
              })),
            })),
          })),
        })),
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      });

      const result = await dashboardService.getStudentDashboardData(studentId);

      expect(result).toEqual({
        activePlan: null,
        nextClass: null,
      });
      expect(mockFrom).toHaveBeenNthCalledWith(1, 'payments');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'enrollments');
      expect(mockFrom).toHaveBeenNthCalledWith(3, 'profiles');
    });

    it('debería lanzar error si la query de payments falla', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: null, error: new Error('Error en payments') }),
              })),
            })),
          })),
        })),
      });
      const mockEnrollmentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: mockEnrollmentsOrder,
              })),
            })),
          })),
        })),
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      });

      await expect(dashboardService.getStudentDashboardData(studentId)).rejects.toThrow('Error en payments');
    });

    it('debería lanzar error si la query de enrollments falla', async () => {
      const mockPaymentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [mockActivePlan], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: mockPaymentsOrder,
            })),
          })),
        })),
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: null, error: new Error('Error en enrollments') }),
                })),
              })),
            })),
          })),
        })),
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      });

      await expect(dashboardService.getStudentDashboardData(studentId)).rejects.toThrow('Error en enrollments');
    });

    it('debería usar el plan del perfil como fallback si no hay pago', async () => {
      const mockPaymentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: mockPaymentsOrder,
            })),
          })),
        })),
      });

      const mockEnrollmentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: mockEnrollmentsOrder,
              })),
            })),
          })),
        })),
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: mockProfileWithPlan, error: null }),
          })),
        })),
      });

      const result = await dashboardService.getStudentDashboardData(studentId);

      expect(result).toEqual({
        activePlan: {
          plan_id: 'plan-001',
          plan_details: 'Plan Mensual',
          expiration_date: FUTURE_PLAN_EXPIRATION,
        },
        nextClass: null,
      });
      expect(mockFrom).toHaveBeenNthCalledWith(1, 'payments');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'enrollments');
      expect(mockFrom).toHaveBeenNthCalledWith(3, 'profiles');
    });

    it('no debería usar el plan del perfil como activo si ya expiró', async () => {
      const mockPaymentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: mockPaymentsOrder,
            })),
          })),
        })),
      });

      const mockEnrollmentsOrder = vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      }));

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: mockEnrollmentsOrder,
              })),
            })),
          })),
        })),
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: mockProfileWithExpiredPlan, error: null }),
          })),
        })),
      });

      const result = await dashboardService.getStudentDashboardData(studentId);

      expect(result).toEqual({
        activePlan: null,
        nextClass: null,
      });
      expect(mockFrom).toHaveBeenNthCalledWith(1, 'payments');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'enrollments');
      expect(mockFrom).toHaveBeenNthCalledWith(3, 'profiles');
    });
  });

  // ────────────────────────────────────────────
  // getStudentClassLimit — per-activity quota
  // ────────────────────────────────────────────
  describe('getStudentClassLimit', () => {
    const studentId = 'stu-001';

    const mockPlanWithActivities = {
      id: 'plan-001',
      name: 'Plan Mensual',
      price: 25000,
      classes_per_week: 3,
      is_active: true,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
      plan_activities: [
        { id: 'pa-001', plan_id: 'plan-001', activity_name: 'Boxeo', classes_per_week: 2, created_at: '2024-01-01T00:00:00Z' },
        { id: 'pa-002', plan_id: 'plan-001', activity_name: 'Yoga', classes_per_week: 1, created_at: '2024-01-01T00:00:00Z' },
      ],
    };

    const mockQuotaMap = {
      Boxeo: { activity_id: 'pa-001', activity_name: 'Boxeo', total: 8, consumed: 3, remaining: 5 },
      Yoga: { activity_id: 'pa-002', activity_name: 'Yoga', total: 4, consumed: 1, remaining: 3 },
    };

    it('debería devolver el límite total y el desglose por actividad desde el pago activo', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({
                  data: [{ plan_id: 'plan-001', plans: mockPlanWithActivities }],
                  error: null,
                }),
              })),
            })),
          })),
        })),
      });
      mockGetRemainingQuota.mockResolvedValue(mockQuotaMap);

      const result = await dashboardService.getStudentClassLimit(studentId);

      expect(mockFrom).toHaveBeenCalledWith('payments');
      expect(mockGetRemainingQuota).toHaveBeenCalled();
      expect(result.limit).toBe(12);
      expect(result.classesPerWeek).toBe(3);
      expect(result.perActivity).toEqual(mockQuotaMap);
    });

    it('debería usar el plan del perfil como fallback si no hay pago activo', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              })),
            })),
          })),
        })),
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: { plan_id: 'plan-001', plans: mockPlanWithActivities },
              error: null,
            }),
          })),
        })),
      });
      mockGetRemainingQuota.mockResolvedValue(mockQuotaMap);

      const result = await dashboardService.getStudentClassLimit(studentId);

      expect(mockFrom).toHaveBeenNthCalledWith(1, 'payments');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'profiles');
      expect(result.limit).toBe(12);
      expect(result.classesPerWeek).toBe(3);
      expect(result.perActivity).toEqual(mockQuotaMap);
    });

    it('debería devolver límite 0 cuando el alumno no tiene plan', async () => {
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              })),
            })),
          })),
        })),
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: { plan_id: null, plans: null },
              error: null,
            }),
          })),
        })),
      });

      const result = await dashboardService.getStudentClassLimit(studentId);

      expect(result.limit).toBe(0);
      expect(result.classesPerWeek).toBe(0);
      expect(result.perActivity).toEqual({});
      expect(mockGetRemainingQuota).not.toHaveBeenCalled();
    });
  });
});
