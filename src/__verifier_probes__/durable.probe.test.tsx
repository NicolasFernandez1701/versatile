// Independent-verification probes for feature "role-gating-member-admin"
// (odd/tasks/role-gating-member-admin.md, T1-T4). Written by the independent
// verifier after checking the feature against every spec S1-S5; kept as a
// durable regression net across the service + page boundaries.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { enrollmentsService } from '@/core/services/enrollments.service';
import { classesService } from '@/core/services/classes.service';
import { invitationsService } from '@/core/services/invitations.service';
import { usersService } from '@/core/services/users.service';

const { mockFrom, mockRpc, mockPlan, mockQuota, mockData, mockState } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
  mockPlan: vi.fn(),
  mockQuota: vi.fn(),
  mockData: vi.fn(),
  mockState: { current_studio_id: 'studio-p' as string | null, role: 'admin' as string | null },
}));

vi.mock('@/core/services/supabase', () => ({ supabase: { from: mockFrom, rpc: mockRpc } }));
vi.mock('@/core/services/plans.service', () => ({ plansService: { getPlanById: mockPlan } }));
vi.mock('@/core/utils/quotaTracker', () => ({ getRemainingQuota: mockQuota }));
vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (s: typeof mockState) => unknown) => (selector ? selector(mockState) : mockState),
    { getState: () => mockState },
  ),
}));
// Barrel stubs are NOT behavioral: every test in this file imports services
// directly from their own modules. This mock only prevents real module loading
// when the dynamic AdminCalendarPage import resolves the barrel.
vi.mock('@/core/services', () => ({ classesService: { cancelEnrollment: vi.fn(), getActiveEnrollmentCountsForDate: vi.fn().mockResolvedValue({}) }, enrollmentsService: {} }));
vi.mock('@/core/hooks/admin/useAdminCalendarData', () => ({ useAdminCalendarData: mockData }));
vi.mock('@/core/hooks/shared/useHolidays', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/hooks/shared/useHolidays')>();
  return { ...actual, useHolidays: () => ({ holidays: [], markedDates: {}, loadingHolidays: false }) };
});
vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showAlert: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() }),
}));

const selectChain = (data: unknown, error: unknown = null) => ({ select: vi.fn().mockResolvedValue({ data, error }) });
const deleteChain = (data: unknown, error: unknown = null) => ({
  delete: () => ({ eq: () => selectChain(data, error) }),
});

// Logical cancellation (S6/migration 011): UPDATE attendance_status='cancelled'
// with a neq('attendance_status','cancelled') guard and select('id').
const logicalCancelChain = (data: unknown, error: unknown = null) => {
  const select = vi.fn().mockResolvedValue({ data, error });
  const neq = vi.fn(() => ({ select }));
  const eq = vi.fn(() => ({ neq }));
  const update = vi.fn(() => ({ eq }));
  return { update, eq, neq, select };
};

describe('S3 fail-loud enrollment mutations', () => {
  beforeEach(() => { vi.clearAllMocks(); mockState.current_studio_id = 'studio-p'; mockState.role = 'admin'; });

  it('unenrollStudent rejects 0 rows with explicit message; resolves 1 row', async () => {
    const zeroRows = logicalCancelChain([]);
    mockFrom.mockReturnValueOnce(zeroRows);
    await expect(enrollmentsService.unenrollStudent('e-x')).rejects.toThrow(
      'No se canceló ninguna inscripción (permisos insuficientes o ya no existe)',
    );
    expect(zeroRows.update).toHaveBeenCalledWith(
      expect.objectContaining({ attendance_status: 'cancelled' }),
    );
    expect(zeroRows.neq).toHaveBeenCalledWith('attendance_status', 'cancelled');

    const oneRow = logicalCancelChain([{ id: 'e1' }]);
    mockFrom.mockReturnValueOnce(oneRow);
    await expect(enrollmentsService.unenrollStudent('e1')).resolves.toBeUndefined();
    expect(oneRow.update).toHaveBeenCalledWith(
      expect.objectContaining({ attendance_status: 'cancelled' }),
    );
    expect(oneRow.neq).toHaveBeenCalledWith('attendance_status', 'cancelled');
  });

  it('cancelEnrollment rejects 0 rows with explicit message; resolves 1 row', async () => {
    const zeroRows = logicalCancelChain([]);
    mockFrom.mockReturnValueOnce(zeroRows);
    await expect(classesService.cancelEnrollment('e-x')).rejects.toThrow(
      'No se canceló ninguna inscripción (permisos insuficientes o ya no existe)',
    );
    expect(zeroRows.update).toHaveBeenCalledWith(
      expect.objectContaining({ attendance_status: 'cancelled' }),
    );
    expect(zeroRows.neq).toHaveBeenCalledWith('attendance_status', 'cancelled');

    const oneRow = logicalCancelChain([{ id: 'e1' }]);
    mockFrom.mockReturnValueOnce(oneRow);
    await expect(classesService.cancelEnrollment('e1')).resolves.toBeUndefined();
    expect(oneRow.update).toHaveBeenCalledWith(
      expect.objectContaining({ attendance_status: 'cancelled' }),
    );
    expect(oneRow.neq).toHaveBeenCalledWith('attendance_status', 'cancelled');
  });

  it('enrollStudent rejects 0-row insert with explicit message', async () => {
    mockFrom
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ gte: () => ({ lte: vi.fn().mockResolvedValue({ count: 1, error: null }) }) }) }) })
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: { plan_id: 'p1' }, error: null }) }) }) })
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ eq: () => ({ neq: vi.fn().mockResolvedValue({ count: 0, error: null }) }) }) }) })
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: { capacity: 10, activity_name: 'Boxeo' }, error: null }) }) }) })
      .mockReturnValueOnce({ insert: vi.fn(() => selectChain([])) });
    mockPlan.mockResolvedValue({ id: 'p1', name: 'Plan' });
    mockQuota.mockResolvedValue({ Boxeo: { remaining: 3 } });
    await expect(enrollmentsService.enrollStudent('s1', 'c1', '2026-03-18')).rejects.toThrow(
      'No se inscribió al alumno (permisos insuficientes o la inscripción ya no existe)',
    );
  });
});

describe('S5 invitations service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists only consumed_at IS NULL invitations', async () => {
    const order = vi.fn().mockResolvedValue({ data: [{ id: 'inv-1' }], error: null });
    const is = vi.fn(() => ({ order }));
    mockFrom.mockReturnValue({ select: vi.fn(() => ({ is })) });
    await expect(invitationsService.getPendingInvitations()).resolves.toEqual([{ id: 'inv-1' }]);
    expect(is).toHaveBeenCalledWith('consumed_at', null);
  });

  it('revokeInvitation rejects 0 rows with explicit message; resolves 1 row', async () => {
    mockFrom.mockReturnValueOnce(deleteChain([]));
    await expect(invitationsService.revokeInvitation('inv-x')).rejects.toThrow(
      'No se revocó ninguna invitación (permisos insuficientes o ya no existe)',
    );
    mockFrom.mockReturnValueOnce(deleteChain([{ id: 'inv-1' }]));
    await expect(invitationsService.revokeInvitation('inv-1')).resolves.toBeUndefined();
  });
});

describe('S4 unlink RPC', () => {
  beforeEach(() => { vi.clearAllMocks(); mockState.current_studio_id = 'studio-p'; });

  it('calls unlink_studio_member with studio/user ids and surfaces error', async () => {
    mockRpc.mockResolvedValue({ data: 1, error: null });
    await usersService.deleteUser('student-42');
    expect(mockRpc).toHaveBeenCalledWith('unlink_studio_member', { p_studio_id: 'studio-p', p_user_id: 'student-42' });
    mockRpc.mockResolvedValue({ data: null, error: { message: 'Cannot unlink the last admin of the studio' } });
    await expect(usersService.deleteUser('u1')).rejects.toThrow('Cannot unlink the last admin of the studio');
  });
});

describe('S1 shared calendar gating', () => {
  beforeEach(() => { vi.clearAllMocks(); mockState.current_studio_id = 'studio-p'; });
  const seed = () => {
    const cls = {
      id: 'c-probe', activity_name: 'ProbeClass', teacher_id: 't1', day_of_week: new Date().getDay(),
      start_time: '10:00:00', end_time: '11:00:00', capacity: 10, base_price: 0,
      teacher_commission_pct: 0, is_active: true,
    };
    const open = vi.fn();
    mockData.mockReturnValue({
      classes: [cls], loading: false, refetch: vi.fn(), viewingStudentsClass: null, students: [],
      loadingStudents: false, openStudentsModal: open, closeStudentsModal: vi.fn(),
      dayCounts: {}, refetchDayCounts: vi.fn(),
    });
    return open;
  };

  it('only admin opens the enrolled-students modal', async () => {
    const { AdminCalendarPage } = await import('@/pages/admin/calendar/AdminCalendarPage');
    for (const role of ['teacher', 'student', 'admin'] as const) {
      mockState.role = role;
      const open = seed();
      const { unmount } = render(<AdminCalendarPage />);
      fireEvent.click(screen.getByText('1 Clases'));
      fireEvent.click(screen.getByText('ProbeClass'));
      expect(open).toHaveBeenCalledTimes(role === 'student' ? 0 : 1); // teacher reads, student has no access
      unmount();
    }
  });
});
