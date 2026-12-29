import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TeacherClassesPage } from './TeacherClassesPage';
import type { ClassEntity } from '@/core/types/classes.types';
import type { EnrollmentEntity } from '@/core/types/enrollments.types';

const mockUseTeacherClasses = vi.hoisted(() => vi.fn());
const mockUseClassAttendance = vi.hoisted(() => vi.fn());

vi.mock('@/core/hooks/teacher/useTeacherClasses', () => ({
  useTeacherClasses: mockUseTeacherClasses,
}));

vi.mock('@/core/hooks/teacher/useClassAttendance', () => ({
  useClassAttendance: mockUseClassAttendance,
}));

const CLASS: ClassEntity = {
  id: 'cls-1',
  activity_name: 'Boxeo',
  teacher_id: 'tea-1',
  day_of_week: 3,
  start_time: '19:00:00',
  end_time: '20:00:00',
  capacity: 15,
  base_price: 5000,
  teacher_commission_pct: 50,
  is_active: true,
};

const ENROLLMENTS: EnrollmentEntity[] = [
  {
    id: 'enr-active',
    student_id: 'stu-1',
    class_id: 'cls-1',
    reservation_date: '2026-07-10',
    attendance_status: 'pending',
    payment_status: null,
    cancelled_at: null,
    created_at: '',
    profiles: {
      full_name: 'María Activa',
      email: 'maria@test.com',
      phone: '111',
    },
  },
  {
    id: 'enr-cancelled',
    student_id: 'stu-2',
    class_id: 'cls-1',
    reservation_date: '2026-07-09',
    attendance_status: 'cancelled',
    payment_status: null,
    cancelled_at: '2026-07-08T12:00:00.000Z',
    created_at: '',
    profiles: {
      full_name: 'Juan Baja',
      email: 'juan@test.com',
      phone: '222',
    },
  },
];

describe('TeacherClassesPage — padrón lists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseTeacherClasses.mockReturnValue({
      classes: [CLASS],
      loading: false,
      selectedClass: CLASS,
      setSelectedClass: vi.fn(),
      activeTab: 'padron',
      setActiveTab: vi.fn(),
      todayStr: '2026-07-10',
    });
    mockUseClassAttendance.mockReturnValue({
      enrollments: ENROLLMENTS,
      attendances: [],
      loadingDetails: false,
      handleToggleAttendance: vi.fn(),
    });
  });

  it('separates active enrollees from cancelled drop-outs with dates', () => {
    render(<TeacherClassesPage />);

    expect(screen.getByText(/Inscriptos \(1\)/)).toBeInTheDocument();
    expect(screen.getByText('María Activa')).toBeInTheDocument();
    expect(screen.getByText(/2026-07-10/)).toBeInTheDocument();
    expect(screen.getByText(/Bajas \(1\)/)).toBeInTheDocument();
    expect(screen.getByText('Juan Baja')).toBeInTheDocument();
    expect(screen.getByText(/2026-07-09/)).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(new Date('2026-07-08T12:00:00.000Z').toLocaleDateString('es-AR').replace(/\//g, '\\/')),
      ),
    ).toBeInTheDocument();
  });
});
