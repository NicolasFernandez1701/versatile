import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TeacherDashboard } from './TeacherDashboard';
import type { ClassEntity } from '@/core/types/classes.types';

const mockGetClassesByTeacher = vi.hoisted(() => vi.fn());
const mockGetClassActiveCounts = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  classesService: {
    getClassesByTeacher: mockGetClassesByTeacher,
    getClassActiveCounts: mockGetClassActiveCounts,
  },
}));

vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { id: 'teacher-1' },
    current_studio_id: 'studio-1',
  }),
}));

describe('TeacherDashboard — active class counts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const today = new Date().getDay();
    const classToday: ClassEntity = {
      id: 'cls-1',
      activity_name: 'Boxeo',
      teacher_id: 'teacher-1',
      day_of_week: today,
      start_time: '19:00:00',
      end_time: '20:00:00',
      capacity: 15,
      base_price: 5000,
      teacher_commission_pct: 50,
      is_active: true,
    };
    mockGetClassesByTeacher.mockResolvedValue([classToday]);
    mockGetClassActiveCounts.mockResolvedValue([
      { class_id: 'cls-1', active_count: 3 },
    ]);
  });

  it('uses the active-counts RPC to display non-cancelled enrollees', async () => {
    render(<TeacherDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/3 alumnos\s+inscriptos/)).toBeInTheDocument();
    });
    expect(mockGetClassActiveCounts).toHaveBeenCalledWith('studio-1');
  });
});
