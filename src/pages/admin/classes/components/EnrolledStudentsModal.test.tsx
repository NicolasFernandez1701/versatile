import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EnrolledStudentsModal } from './EnrolledStudentsModal';
import type { EnrolledStudentsModalProps } from './EnrolledStudentsModal.types';
import type { EnrollmentEntity } from '@/core/types/classes.types';

// --- Hoisted mocks ---

const mockRequestRemove = vi.hoisted(() => vi.fn());
const mockCancelRemove = vi.hoisted(() => vi.fn());
const mockConfirmRemove = vi.hoisted(() => vi.fn());

vi.mock('@/core/hooks/admin/useEnrolledStudentsRemoval', () => ({
  useEnrolledStudentsRemoval: () => ({
    removingId: null,
    studentToCancel: null,
    requestRemove: mockRequestRemove,
    cancelRemove: mockCancelRemove,
    confirmRemove: mockConfirmRemove,
  }),
}));

// --- Test fixtures ---

const STUDENTS: EnrollmentEntity[] = [
  {
    id: 'enrollment-1',
    class_id: 'class-1',
    student_id: 'student-1',
    reservation_date: '2026-03-18',
    attendance_status: 'pending',
    profiles: { id: 'student-1', full_name: 'Sofía Alumna' },
  },
];

function renderModal(overrides: Partial<EnrolledStudentsModalProps> = {}) {
  const props: EnrolledStudentsModalProps = {
    title: 'Funcional',
    isOpen: true,
    onClose: vi.fn(),
    students: STUDENTS,
    isLoading: false,
    onStudentRemoved: vi.fn(),
    ...overrides,
  };
  return render(<EnrolledStudentsModal {...props} />);
}

function getRemoveButton(container: HTMLElement): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>('.icon-btn.text-danger');
  if (!button) throw new Error('No se encontró el botón de baja del alumno');
  return button;
}

describe('EnrolledStudentsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('no muestra el botón de baja por defecto (solo admin gestiona bajas)', () => {
    const { container } = renderModal();

    expect(container.querySelector('.icon-btn.text-danger')).toBeNull();
  });

  it('muestra el botón de baja con canRemove y delega la baja al confirmar', () => {
    const { container } = renderModal({ canRemove: true });

    const removeButton = getRemoveButton(container);
    fireEvent.click(removeButton);

    expect(mockRequestRemove).toHaveBeenCalledWith('enrollment-1');
  });

  it('oculta el botón de baja cuando canRemove es false', () => {
    const { container } = renderModal({ canRemove: false });

    expect(container.querySelector('.icon-btn.text-danger')).toBeNull();
    expect(screen.getByText('Sofía Alumna')).toBeInTheDocument();
  });
});
