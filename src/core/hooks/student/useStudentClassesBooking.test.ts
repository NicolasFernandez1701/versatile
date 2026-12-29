import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  CANCEL_CUTOFF_MINUTES,
  buildClassDateTime,
  isActivityAvailable,
  isCancelWindowOpen,
  useEnrollClass,
  useCancelClass,
} from './useStudentClassesBooking';
import type { StudentClassLimit } from '@/core/types/dashboard.types';

const mockSelfEnroll = vi.hoisted(() => vi.fn());
const mockSelfEnrollDropin = vi.hoisted(() => vi.fn());
const mockSelfCancelEnrollment = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockRefresh = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  enrollmentsService: {
    selfEnroll: mockSelfEnroll,
    selfEnrollDropin: mockSelfEnrollDropin,
    selfCancelEnrollment: mockSelfCancelEnrollment,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showSuccess: mockShowSuccess, showError: mockShowError }),
}));

const basePlanLimits: StudentClassLimit = {
  limit: 12,
  classesPerWeek: 3,
  perActivity: {
    yoga: {
      activity_id: 'act-001',
      activity_name: 'Yoga',
      total: 12,
      consumed: 4,
      remaining: 8,
    },
    pilates: {
      activity_id: 'act-002',
      activity_name: 'Pilates',
      total: 4,
      consumed: 4,
      remaining: 0,
    },
  },
};

describe('isActivityAvailable', () => {
  it('returns true when activity has remaining quota', () => {
    expect(isActivityAvailable('yoga', basePlanLimits)).toBe(true);
  });

  it('returns false when activity is exhausted', () => {
    expect(isActivityAvailable('pilates', basePlanLimits)).toBe(false);
  });

  it('returns false when total limit is reached', () => {
    const limits: StudentClassLimit = {
      ...basePlanLimits,
      limit: 8,
      perActivity: {
        yoga: {
          activity_id: 'act-001',
          activity_name: 'Yoga',
          total: 12,
          consumed: 8,
          remaining: 4,
        },
      },
    };

    expect(isActivityAvailable('yoga', limits)).toBe(false);
  });

  it('returns true when activity is missing from plan limits', () => {
    expect(isActivityAvailable('crossfit', basePlanLimits)).toBe(true);
  });
});

describe('cancel cutoff helpers', () => {
  it('builds the class local datetime from reservation date and start time', () => {
    const result = buildClassDateTime('2026-09-02', '19:30:00');

    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(8);
    expect(result.getDate()).toBe(2);
    expect(result.getHours()).toBe(19);
    expect(result.getMinutes()).toBe(30);
    expect(result.getSeconds()).toBe(0);
  });

  it('closes the cancel window when the class starts in less than the cutoff', () => {
    const classDateTime = new Date(2026, 8, 2, 19, 0, 0);
    const now = new Date(2026, 8, 2, 18, 45, 0);

    expect(isCancelWindowOpen(classDateTime, now)).toBe(false);
  });

  it('keeps the cancel window open when the class starts beyond the cutoff', () => {
    const classDateTime = new Date(2026, 8, 2, 19, 0, 0);
    const now = new Date(2026, 8, 2, 18, 15, 0);

    expect(isCancelWindowOpen(classDateTime, now)).toBe(true);
  });

  it('uses a 30 minute cutoff', () => {
    expect(CANCEL_CUTOFF_MINUTES).toBe(30);
  });
});

describe('useEnrollClass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelfEnroll.mockResolvedValue(undefined);
    mockSelfEnrollDropin.mockResolvedValue(undefined);
    mockRefresh.mockResolvedValue(undefined);
  });

  it('calls selfEnroll with only the class id', async () => {
    const { result } = renderHook(() => useEnrollClass({ studentId: 'student-001', refresh: mockRefresh }));

    const classDate = new Date('2026-07-10');
    await act(async () => {
      await result.current.enroll('class-001', classDate);
    });

    expect(mockSelfEnroll).toHaveBeenCalledWith('class-001');
  });

  it('shows success toast on success', async () => {
    const { result } = renderHook(() => useEnrollClass({ studentId: 'student-001', refresh: mockRefresh }));

    await act(async () => {
      await result.current.enroll('class-001', new Date('2026-07-10'));
    });

    expect(mockShowSuccess).toHaveBeenCalledWith('¡Lugar reservado con éxito!');
  });

  it('calls refresh after success', async () => {
    const { result } = renderHook(() => useEnrollClass({ studentId: 'student-001', refresh: mockRefresh }));

    await act(async () => {
      await result.current.enroll('class-001', new Date('2026-07-10'));
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('shows error on failure', async () => {
    mockSelfEnroll.mockRejectedValueOnce(new Error('No hay cupo'));

    const { result } = renderHook(() => useEnrollClass({ studentId: 'student-001', refresh: mockRefresh }));

    await act(async () => {
      await result.current.enroll('class-001', new Date('2026-07-10'));
    });

    expect(mockShowError).toHaveBeenCalledWith('No hay cupo');
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('uses the authenticated student from self_enroll even when the legacy studentId prop is missing', async () => {
    const { result } = renderHook(() => useEnrollClass({ studentId: undefined, refresh: mockRefresh }));

    await act(async () => {
      await result.current.enroll('class-001', new Date('2026-07-10'));
    });

    expect(mockSelfEnroll).toHaveBeenCalledWith('class-001');
  });

  it('books through self_enroll_dropin when the student has no active plan and the class has a drop-in price', async () => {
    const { result } = renderHook(() =>
      useEnrollClass({ studentId: 'student-001', refresh: mockRefresh, hasActivePlan: false }),
    );

    await act(async () => {
      await result.current.enroll('class-dropin', new Date('2026-07-10'), 5000);
    });

    expect(mockSelfEnrollDropin).toHaveBeenCalledWith('class-dropin');
    expect(mockSelfEnroll).not.toHaveBeenCalled();
    expect(mockShowSuccess).toHaveBeenCalledWith('Reserva registrada. Pendiente de pago.');
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the plan-based self_enroll path when the student has an active plan', async () => {
    const { result } = renderHook(() =>
      useEnrollClass({ studentId: 'student-001', refresh: mockRefresh, hasActivePlan: true }),
    );

    await act(async () => {
      await result.current.enroll('class-001', new Date('2026-07-10'), 5000);
    });

    expect(mockSelfEnroll).toHaveBeenCalledWith('class-001');
    expect(mockSelfEnrollDropin).not.toHaveBeenCalled();
  });
});

describe('useCancelClass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelfCancelEnrollment.mockResolvedValue(undefined);
    mockRefresh.mockResolvedValue(undefined);
  });

  it('calls selfCancelEnrollment with reservation id', async () => {
    const { result } = renderHook(() => useCancelClass({ refresh: mockRefresh }));

    await act(async () => {
      await result.current.cancel('res-001');
    });

    expect(mockSelfCancelEnrollment).toHaveBeenCalledWith('res-001');
  });

  it('shows success toast on success', async () => {
    const { result } = renderHook(() => useCancelClass({ refresh: mockRefresh }));

    await act(async () => {
      await result.current.cancel('res-001');
    });

    expect(mockShowSuccess).toHaveBeenCalledWith(
      'Tu reserva fue cancelada. Te esperamos otra vez.',
    );
  });

  it('calls refresh after success', async () => {
    const { result } = renderHook(() => useCancelClass({ refresh: mockRefresh }));

    await act(async () => {
      await result.current.cancel('res-001');
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('shows error on failure', async () => {
    mockSelfCancelEnrollment.mockRejectedValueOnce(new Error('No se pudo cancelar'));

    const { result } = renderHook(() => useCancelClass({ refresh: mockRefresh }));

    await act(async () => {
      await result.current.cancel('res-001');
    });

    expect(mockShowError).toHaveBeenCalledWith('No se pudo cancelar');
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
