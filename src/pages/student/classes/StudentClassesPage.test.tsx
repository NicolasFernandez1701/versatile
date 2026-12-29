import { render, fireEvent, waitFor } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StudentClassesPage } from './StudentClassesPage';
import { useStudentClassesData } from '@/core/hooks/student/useStudentClassesData';
import type { AttendanceRecord } from '@/core/types/attendance.types';
import type { ClassEntity } from '@/core/types/classes.types';
import type { StudentClassLimit } from '@/core/types/dashboard.types';

const mockSelfEnroll = vi.hoisted(() => vi.fn());
const mockSelfEnrollDropin = vi.hoisted(() => vi.fn());
const mockSelfCancelEnrollment = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  enrollmentsService: {
    selfEnroll: mockSelfEnroll,
    selfEnrollDropin: mockSelfEnrollDropin,
    selfCancelEnrollment: mockSelfCancelEnrollment,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({
    showAlert: vi.fn(),
    showError: mockShowError,
    showSuccess: mockShowSuccess,
  }),
}));

vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'student-1' }, current_studio_id: 'studio-1' }),
}));

vi.mock('@/core/hooks/student/useStudentClassesData', () => ({
  useStudentClassesData: vi.fn(),
}));

// Monday 2026-08-31: the current week starts in the previous month, which is the
// case where chained setDate() calls used to drift into earlier months.
const MONDAY_WEEK_CROSSES_MONTH = new Date(2026, 7, 31, 12, 0, 0);
// Tuesday 2026-09-15: the current week starts inside the same month.
const TUESDAY_MID_MONTH = new Date(2026, 8, 15, 12, 0, 0);
// Wednesday of the MONDAY_WEEK_CROSSES_MONTH week.
const WEDNESDAY_OF_CROSS_MONTH_WEEK = new Date(2026, 8, 2, 12, 0, 0);

const PLAN_LIMITS: StudentClassLimit = { limit: 10, classesPerWeek: 5, perActivity: {} };
const PLANLESS_LIMITS: StudentClassLimit = { limit: 0, classesPerWeek: 0, perActivity: {} }; 

const WEDNESDAY_CLASS: ClassEntity = {
  id: 'class-wed',
  activity_name: 'Boxeo',
  teacher_id: 'teacher-1',
  day_of_week: 3,
  start_time: '19:00:00',
  end_time: '20:00:00',
  capacity: 20,
  base_price: 0,
  teacher_commission_pct: 0,
  is_active: true,
};

// Mirrors the app's own date convention: a local-noon date rendered as its UTC day.
function isoDay(date: Date): string {
  return date.toISOString().split('T')[0];
}

function localMonthDay(date: Date): string {
  return `${date.getMonth() + 1}-${date.getDate()}`;
}

function weekShape(week: Record<number, Date>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(week).map(([dayOfWeek, date]) => [dayOfWeek, localMonthDay(date)]),
  );
}

interface DataOverrides {
  loading?: boolean;
  classesList?: ClassEntity[];
  reservations?: AttendanceRecord[];
  planLimits?: StudentClassLimit;
}

// Stubs the data hook and records the week map it receives. The derived default
// mirrors the fetch gate: an empty week map leaves the resource disabled and a
// disabled gate reports loading:false.
function stubDataHook(seenWeeks: Array<Record<number, Date>>, overrides: DataOverrides = {}) {
  vi.mocked(useStudentClassesData).mockImplementation((weekDates: Record<number, Date>) => {
    seenWeeks.push(weekDates);

    return {
      loading: overrides.loading ?? Object.keys(weekDates).length > 0,
      classesList: overrides.classesList ?? [],
      reservations: overrides.reservations ?? [],
      planLimits: overrides.planLimits ?? PLAN_LIMITS,
      loadData: async () => {},
    };
  });
}

function renderPageRecordingFrames(frames: string[]) {
  function Frames() {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
      frames.push(ref.current?.innerHTML ?? '');
    });

    return (
      <div ref={ref}>
        <StudentClassesPage />
      </div>
    );
  }

  return render(<Frames />);
}

describe('StudentClassesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the loader on the first frame instead of an empty grid', () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    stubDataHook([]);
    const frames: string[] = [];

    renderPageRecordingFrames(frames);

    expect(frames.length).toBeGreaterThan(0);
    expect(frames[0]).toContain('loader-container');
    expect(frames[0]).not.toContain('Reservar Clases');
  });

  it('covers the whole week when the current week started in the previous month', () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    const seenWeeks: Array<Record<number, Date>> = [];
    stubDataHook(seenWeeks);

    renderPageRecordingFrames([]);

    expect(Object.keys(seenWeeks[0]).map(Number).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(weekShape(seenWeeks[0])).toEqual({
      1: '8-31',
      2: '9-1',
      3: '9-2',
      4: '9-3',
      5: '9-4',
      6: '9-5',
      0: '9-6',
    });
  });

  it('covers the whole week when the current week starts inside the month', () => {
    vi.setSystemTime(TUESDAY_MID_MONTH);
    const seenWeeks: Array<Record<number, Date>> = [];
    stubDataHook(seenWeeks);

    renderPageRecordingFrames([]);

    expect(Object.keys(seenWeeks[0]).map(Number).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(weekShape(seenWeeks[0])).toEqual({
      1: '9-14',
      2: '9-15',
      3: '9-16',
      4: '9-17',
      5: '9-18',
      6: '9-19',
      0: '9-20',
    });
  });

  it('shows an existing reservation for the rendered day as reserved', () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'confirmed',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], { loading: false, classesList: [WEDNESDAY_CLASS], reservations: [reservation] });

    const { getByText } = render(<StudentClassesPage />);

    expect(getByText(`Miércoles - ${isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK)}`)).toBeTruthy();
    expect(getByText('Reservado')).toBeTruthy();
    expect(getByText('Cancelar reserva')).toBeTruthy();
  });

  it('books the class through the self_enroll RPC', async () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    mockSelfEnroll.mockResolvedValue(undefined);
    stubDataHook([], { loading: false, classesList: [WEDNESDAY_CLASS] });

    const { getByText } = render(<StudentClassesPage />);
    fireEvent.click(getByText('Reservar Lugar'));

    await waitFor(() => {
      expect(mockSelfEnroll).toHaveBeenCalledWith('class-wed');
    });
    expect(mockShowError).not.toHaveBeenCalled();
  });

  it('shows the drop-in price and books planless students through self_enroll_dropin', async () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    mockSelfEnrollDropin.mockResolvedValue(undefined);
    const pricedClass: ClassEntity = { ...WEDNESDAY_CLASS, base_price: 5000 };
    stubDataHook([], {
      loading: false,
      classesList: [pricedClass],
      planLimits: PLANLESS_LIMITS,
    });

    const { getByText } = render(<StudentClassesPage />);

    expect(getByText('Clase suelta: $5.000')).toBeTruthy();
    fireEvent.click(getByText('Reservar $5.000 — clase suelta'));

    await waitFor(() => {
      expect(mockSelfEnrollDropin).toHaveBeenCalledWith('class-wed');
    });
    expect(mockSelfEnroll).not.toHaveBeenCalled();
  });

  it('shows the pending payment badge for a pending drop-in reservation', () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'pending',
      payment_status: 'pending',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], {
      loading: false,
      classesList: [{ ...WEDNESDAY_CLASS, base_price: 5000 }],
      reservations: [reservation],
      planLimits: PLANLESS_LIMITS,
    });

    const { getByText } = render(<StudentClassesPage />);

    expect(getByText('Pendiente de pago')).toBeTruthy();
  });

  it('shows the paid badge for a paid drop-in reservation', () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'pending',
      payment_status: 'paid',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], {
      loading: false,
      classesList: [{ ...WEDNESDAY_CLASS, base_price: 5000 }],
      reservations: [reservation],
      planLimits: PLANLESS_LIMITS,
    });

    const { getByText } = render(<StudentClassesPage />);

    expect(getByText('Pagada')).toBeTruthy();
  });

  it('opens the cancel confirmation modal and only cancels after confirming', async () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    mockSelfCancelEnrollment.mockResolvedValue(undefined);
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'confirmed',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], {
      loading: false,
      classesList: [WEDNESDAY_CLASS],
      reservations: [reservation],
    });

    const { getByText } = render(<StudentClassesPage />);
    fireEvent.click(getByText('Cancelar reserva'));

    expect(getByText('Cancelar Reserva')).toBeTruthy();
    expect(
      getByText('¿Querés cancelar tu lugar en Boxeo el Miércoles? Se libera tu cupo.'),
    ).toBeTruthy();
    expect(getByText('Sí, cancelar')).toBeTruthy();
    expect(getByText('Volver')).toBeTruthy();
    expect(mockSelfCancelEnrollment).not.toHaveBeenCalled();

    fireEvent.click(getByText('Sí, cancelar'));

    await waitFor(() => {
      expect(mockSelfCancelEnrollment).toHaveBeenCalledWith('enr-1');
    });
    await waitFor(() => {
      expect(mockShowSuccess).toHaveBeenCalledWith(
        'Tu reserva fue cancelada. Te esperamos otra vez.',
      );
    });
  });

  it('disables the cancel button with a hint when the class starts in less than 30 minutes', () => {
    vi.setSystemTime(new Date(2026, 8, 2, 18, 45, 0));
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'confirmed',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], {
      loading: false,
      classesList: [WEDNESDAY_CLASS],
      reservations: [reservation],
    });

    const { getByText, queryByText } = render(<StudentClassesPage />);
    const cancelButton = getByText('Cancelar reserva') as HTMLButtonElement;

    expect(cancelButton.disabled).toBe(true);
    expect(getByText('Cancelación cerrada (menos de 30 min)')).toBeTruthy();

    fireEvent.click(cancelButton);
    expect(queryByText('Sí, cancelar')).toBeNull();
  });

  it('keeps the cancel button enabled when the class starts in more than 30 minutes', () => {
    vi.setSystemTime(new Date(2026, 8, 2, 18, 15, 0));
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'confirmed',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], {
      loading: false,
      classesList: [WEDNESDAY_CLASS],
      reservations: [reservation],
    });

    const { getByText } = render(<StudentClassesPage />);
    const cancelButton = getByText('Cancelar reserva') as HTMLButtonElement;

    expect(cancelButton.disabled).toBe(false);
  });

  it('shows the real error message when cancelling fails', async () => {
    vi.setSystemTime(MONDAY_WEEK_CROSSES_MONTH);
    mockSelfCancelEnrollment.mockRejectedValueOnce(new Error('No se pudo cancelar'));
    const reservation: AttendanceRecord = {
      id: 'enr-1',
      enrollment_id: 'enr-1',
      date: isoDay(WEDNESDAY_OF_CROSS_MONTH_WEEK),
      status: 'confirmed',
      enrollments: { student_id: 'student-1', class_id: 'class-wed' },
    };
    stubDataHook([], {
      loading: false,
      classesList: [WEDNESDAY_CLASS],
      reservations: [reservation],
    });

    const { getByText } = render(<StudentClassesPage />);
    fireEvent.click(getByText('Cancelar reserva'));
    fireEvent.click(getByText('Sí, cancelar'));

    await waitFor(() => {
      expect(mockShowError).toHaveBeenCalledWith('No se pudo cancelar');
    });
  });
});
