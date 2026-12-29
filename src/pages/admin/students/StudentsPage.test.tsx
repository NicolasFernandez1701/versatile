import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StudentsPage } from './StudentsPage';
import type { UserProfile } from '@/core/types/users.types';

// --- Hoisted mocks ---

const mockUseUsersStoreState = vi.hoisted(() => vi.fn());
const mockDeleteUser = vi.hoisted(() => vi.fn());
const mockFetchStudents = vi.hoisted(() => vi.fn());
const mockNavigate = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('@/core/store/useUsersStore', () => ({
  useUsersStore: Object.assign(
    (selector?: (state: ReturnType<typeof mockUseUsersStoreState>) => unknown) => {
      const state = mockUseUsersStoreState();
      if (typeof selector === 'function') return selector(state);
      return state;
    },
    { getState: () => mockUseUsersStoreState() },
  ),
}));

vi.mock('@/core/hooks/admin/useStudentStatus', () => ({
  useStudentStatus: () => ({ getStatus: vi.fn(() => 'Al Día') }),
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showAlert: vi.fn(), showError: mockShowError, showSuccess: mockShowSuccess }),
}));

vi.mock('@/core/hooks/admin/useMemberRoles', () => ({
  useMemberRoles: () => ({
    roles: ['student'],
    loadingRoles: false,
    pendingAction: null,
    error: null,
    addRole: vi.fn(),
    removeRole: vi.fn(),
    reloadRoles: vi.fn(),
  }),
}));

// --- Test fixtures ---

const STUDENT: UserProfile = {
  id: 'student-1',
  full_name: 'Juan Alumno',
  email: 'juan@test.com',
} as unknown as UserProfile;

function setupStore(overrides: Record<string, unknown> = {}) {
  mockUseUsersStoreState.mockReturnValue({
    students: [STUDENT],
    teachers: [],
    loading: false,
    error: null,
    fetchStudents: mockFetchStudents,
    deleteUser: mockDeleteUser,
    reset: vi.fn(),
    ...overrides,
  });
}

function renderPage() {
  return render(<StudentsPage />);
}

describe('StudentsPage - desvincular alumno', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeleteUser.mockResolvedValue(undefined);
    setupStore();
  });

  it('abre la confirmación al pedir la desvinculación de un alumno', () => {
    renderPage();

    fireEvent.click(screen.getByTitle('Desvincular del estudio'));

    expect(screen.getByText('Desvincular Alumno')).toBeInTheDocument();
  });

  it('al confirmar desvincula al alumno como estudiante', async () => {
    renderPage();

    fireEvent.click(screen.getByTitle('Desvincular del estudio'));
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }));

    await waitFor(() => expect(mockDeleteUser).toHaveBeenCalledWith('student-1', 'student'));
    expect(mockShowSuccess).toHaveBeenCalled();
  });

  it('muestra el error si la desvinculación falla', async () => {
    mockDeleteUser.mockRejectedValue(new Error('No se pudo desvincular al miembro'));

    renderPage();

    fireEvent.click(screen.getByTitle('Desvincular del estudio'));
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }));

    await waitFor(() => expect(mockShowError).toHaveBeenCalled());
  });

  it('aclara en la confirmación de desvincular que se quitan todos los roles', () => {
    renderPage();

    fireEvent.click(screen.getByTitle('Desvincular del estudio'));

    expect(screen.getByText(/Se quitarán TODOS sus roles del estudio/)).toBeInTheDocument();
  });
});

describe('StudentsPage - gestionar roles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupStore();
  });

  it('abre el modal de gestión de roles desde la acción de la tarjeta del alumno', () => {
    renderPage();

    fireEvent.click(screen.getByTitle('Gestionar roles'));

    expect(screen.getByRole('heading', { name: 'Gestionar roles' })).toBeInTheDocument();
  });
});
