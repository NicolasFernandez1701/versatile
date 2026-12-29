import { describe, it, expect, vi, beforeEach } from 'vitest';
import { financesService } from './finances.service';

// ──────────────────────────────────────────────
// 1. Datos de prueba
// ──────────────────────────────────────────────

const STUDIO_ID = 'studio-001';

const mockPayments: unknown[] = [
  {
    id: 'pay-001',
    student_id: 'stu-001',
    amount: 25000,
    payment_date: '2024-06-01',
    expiration_date: '2024-07-01',
    plan_details: 'Plan Mensual',
    payment_method: 'efectivo',
    original_amount: 25000,
    discount_applied: 0,
    surcharge_applied: 0,
    late_payment: false,
    late_fee_applied: false,
    created_at: '2024-06-01T00:00:00Z',
    profiles: { full_name: 'María García', email: 'maria@test.com' },
  },
];

const mockStudentsWithPlans: unknown[] = [
  {
    id: 'stu-001',
    full_name: 'María García',
    email: 'maria@test.com',
    role: 'student',
    plans: {
      id: 'plan-001',
      name: 'Plan Mensual',
      price: 25000,
      classes_per_week: 3,
    },
  },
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

vi.mock('../store/useAuthStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({ current_studio_id: STUDIO_ID, user: { id: 'admin-001' } })),
  },
}));

describe('financesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ────────────────────────────────────────────
  // getPayments (filtered by studioId)
  // ────────────────────────────────────────────
  describe('getPayments', () => {
    it('debería devolver todos los pagos del studio ordenados', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: mockPayments, error: null }),
          })),
        })),
      });

      const result = await financesService.getPayments(STUDIO_ID);

      expect(result).toEqual(mockPayments);
      expect(mockFrom).toHaveBeenCalledWith('payments');
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: null, error: new Error('Error al obtener pagos') }),
          })),
        })),
      });

      await expect(financesService.getPayments(STUDIO_ID)).rejects.toThrow('Error al obtener pagos');
    });
  });

  // ────────────────────────────────────────────
  // getStudentsWithPlans (filtered by studioId)
  // ────────────────────────────────────────────
  describe('getStudentsWithPlans', () => {
    it('debería devolver alumnos del studio con sus planes', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: mockStudentsWithPlans, error: null }),
          })),
        })),
      });

      const result = await financesService.getStudentsWithPlans(STUDIO_ID);

      expect(result).toEqual(mockStudentsWithPlans);
      expect(mockFrom).toHaveBeenCalledWith('profiles');
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: null, error: new Error('Error DB') }),
          })),
        })),
      });

      await expect(financesService.getStudentsWithPlans(STUDIO_ID)).rejects.toThrow('Error DB');
    });
  });

  // ────────────────────────────────────────────
  // hasExistingPayments
  // ────────────────────────────────────────────
  describe('hasExistingPayments', () => {
    it('debería devolver true cuando el alumno tiene pagos previos', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ count: 1, error: null }),
        })),
      });

      const result = await financesService.hasExistingPayments('stu-001');

      expect(result).toBe(true);
      expect(mockFrom).toHaveBeenCalledWith('payments');
    });

    it('debería devolver false cuando el alumno no tiene pagos previos', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
        })),
      });

      const result = await financesService.hasExistingPayments('stu-001');

      expect(result).toBe(false);
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ count: null, error: new Error('Error DB') }),
        })),
      });

      await expect(financesService.hasExistingPayments('stu-001')).rejects.toThrow('Error DB');
    });
  });

  // ────────────────────────────────────────────
  // sellDropin / recordDropinPayment — migration 011 RPCs
  // ────────────────────────────────────────────
  describe('sellDropin', () => {
    it('llama al RPC sell_dropin con alumno, clase, fecha, monto y método', async () => {
      mockRpc.mockResolvedValueOnce({ data: 'enr-dropin', error: null });

      await financesService.sellDropin('stu-001', 'cls-001', '2026-08-15', 6000, 'transferencia');

      expect(mockRpc).toHaveBeenCalledWith('sell_dropin', {
        p_student_id: 'stu-001',
        p_class_id: 'cls-001',
        p_reservation_date: '2026-08-15',
        p_amount: 6000,
        p_method: 'transferencia',
      });
    });

    it('envía monto null y método efectivo por defecto cuando no se especifican', async () => {
      mockRpc.mockResolvedValueOnce({ data: 'enr-dropin', error: null });

      await financesService.sellDropin('stu-001', 'cls-001', '2026-08-15');

      expect(mockRpc).toHaveBeenCalledWith('sell_dropin', {
        p_student_id: 'stu-001',
        p_class_id: 'cls-001',
        p_reservation_date: '2026-08-15',
        p_amount: null,
        p_method: 'efectivo',
      });
    });

    it('propaga el mensaje real del RPC cuando falla', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'La clase ha alcanzado su capacidad máxima para esa fecha.' },
      });

      await expect(
        financesService.sellDropin('stu-001', 'cls-001', '2026-08-15'),
      ).rejects.toThrow('La clase ha alcanzado su capacidad máxima para esa fecha.');
    });
  });

  describe('recordDropinPayment', () => {
    it('llama al RPC record_dropin_payment con la reserva, monto y método', async () => {
      mockRpc.mockResolvedValueOnce({ data: 'pay-dropin', error: null });

      await financesService.recordDropinPayment('enr-001', 5000, 'efectivo');

      expect(mockRpc).toHaveBeenCalledWith('record_dropin_payment', {
        p_enrollment_id: 'enr-001',
        p_amount: 5000,
        p_method: 'efectivo',
      });
    });

    it('envía monto null y método efectivo por defecto cuando no se especifican', async () => {
      mockRpc.mockResolvedValueOnce({ data: 'pay-dropin', error: null });

      await financesService.recordDropinPayment('enr-001');

      expect(mockRpc).toHaveBeenCalledWith('record_dropin_payment', {
        p_enrollment_id: 'enr-001',
        p_amount: null,
        p_method: 'efectivo',
      });
    });

    it('propaga el mensaje real del RPC cuando la reserva no está pendiente', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          message:
            'La reserva no está pendiente de pago (ya está pagada, es de plan o está cancelada)',
        },
      });

      await expect(financesService.recordDropinPayment('enr-001')).rejects.toThrow(
        'La reserva no está pendiente de pago (ya está pagada, es de plan o está cancelada)',
      );
    });
  });

  // ────────────────────────────────────────────
  // recordPayment — atomic record_payment RPC
  // ────────────────────────────────────────────
  describe('recordPayment', () => {
    const payload = {
      student_id: 'stu-001',
      plan_id: 'plan-001',
      amount: 25000,
      expiration_date: '2024-07-01',
      plan_details: 'Plan Mensual',
      payment_method: 'efectivo' as const,
      original_amount: 25000,
      discount_applied: 0,
      surcharge_applied: 0,
      late_payment: false,
      late_fee_applied: false,
      is_first_payment: false,
    };

    it('llama al RPC record_payment con los parámetros del pago y p_new_plan_id null sin cambio de plan', async () => {
      mockRpc.mockResolvedValueOnce({ data: { payment_id: 'pay-123', plan_change_id: null }, error: null });

      const result = await financesService.recordPayment(payload);

      expect(mockRpc).toHaveBeenCalledWith('record_payment', {
        p_studio_id: 'studio-001',
        p_student_id: 'stu-001',
        p_plan_id: 'plan-001',
        p_amount: 25000,
        p_expiration_date: '2024-07-01',
        p_plan_details: 'Plan Mensual',
        p_payment_method: 'efectivo',
        p_original_amount: 25000,
        p_discount_applied: 0,
        p_surcharge_applied: 0,
        p_late_payment: false,
        p_late_fee_applied: false,
        p_is_first_payment: false,
        p_new_plan_id: null,
      });
      expect(result).toEqual({ planChangeAudited: true });
    });

    it('no envía planChange al RPC: lo traduce a p_new_plan_id', async () => {
      const planChangePayload = {
        ...payload,
        planChange: { newPlanId: 'plan-002', studentId: 'stu-001' },
      };
      mockRpc.mockResolvedValueOnce({ data: { payment_id: 'pay-123', plan_change_id: 'pc-001' }, error: null });

      const result = await financesService.recordPayment(planChangePayload);

      expect(mockRpc.mock.calls[0][1]).not.toHaveProperty('planChange');
      expect(mockRpc.mock.calls[0][1].p_new_plan_id).toBe('plan-002');
      expect(result).toEqual({ planChangeAudited: true });
    });

    it('lanza error si no hay studio activo', async () => {
      const { useAuthStore } = await import('../store/useAuthStore');
      vi.mocked(useAuthStore.getState).mockReturnValueOnce(
        { current_studio_id: null } as ReturnType<typeof useAuthStore.getState>,
      );

      await expect(financesService.recordPayment(payload)).rejects.toThrow('No active studio');
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('lanza error si el RPC falla: la atomicidad garantiza que nada quedó persistido', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: new Error('Error al registrar pago') });

      await expect(financesService.recordPayment(payload)).rejects.toThrow('Error al registrar pago');
    });

    it('reporta planChangeAudited: false si el RPC no devolvió plan_change_id con cambio de plan', async () => {
      const planChangePayload = {
        ...payload,
        planChange: { newPlanId: 'plan-002', studentId: 'stu-001' },
      };
      mockRpc.mockResolvedValueOnce({ data: { payment_id: 'pay-123' }, error: null });

      const result = await financesService.recordPayment(planChangePayload);

      expect(result).toEqual({ planChangeAudited: false });
    });
  });
});
