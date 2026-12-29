import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TeachersPage } from './TeachersPage';
import type { StudioMembership } from '@/core/types/auth.types';
import type { UserProfile } from '@/core/types/users.types';

// --- Hoisted mocks ---

const mockLinkSelfAsTeacher = vi.hoisted(() => vi.fn());
const mockCompleteOnboarding = vi.hoisted(() => vi.fn());
const mockGetCurrentUser = vi.hoisted(() => vi.fn());
const mockFetchTeachers = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockSetUser = vi.hoisted(() => vi.fn());
const mockDeleteUser = vi.hoisted(() => vi.fn());
const mockUseAuthStore = vi.hoisted(() => vi.fn());
const mockUseUsersStore = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    linkSelfAsTeacher: mockLinkSelfAsTeacher,
    completeOnboarding: mockCompleteOnboarding,
    deleteUser: vi.fn(),
  },
  authService: {
    getCurrentUser: mockGetCurrentUser,
  },
}));

vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (state: ReturnType<typeof mockUseAuthStore>) => unknown) => {
      const state = mockUseAuthStore();
      if (typeof selector === 'function') return selector(state);
      return state;
    },
    { getState: () => ({ setUser: mockSetUser }) },
  ),
}));

vi.mock('@/core/store/useUsersStore', () => ({
  useUsersStore: Object.assign(
    (selector?: (state: ReturnType<typeof mockUseUsersStore>) => unknown) => {
      const state = mockUseUsersStore();
      if (typeof selector === 'function') return selector(state);
      return state;
    },
    { getState: () => mockUseUsersStore() },
  ),
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({
    showSuccess: mockShowSuccess,
    showError: mockShowError,
  }),
}));

vi.mock('@/core/hooks/admin/useMemberRoles', () => ({
  useMemberRoles: () => ({
    roles: ['teacher'],
    loadingRoles: false,
    pendingAction: null,
    error: null,
    addRole: vi.fn(),
    removeRole: vi.fn(),
    reloadRoles: vi.fn(),
  }),
}));

// --- Test utilities ---

const STUDIO_ID = 'studio-001';

function setupAuthStore(memberships: StudioMembership[]) {
  mockUseAuthStore.mockReturnValue({
    memberships,
    activeRole: memberships[0]?.role ?? null,
    current_studio_id: STUDIO_ID,
  });
}

function setupUsersStore(teachers: UserProfile[] = []) {
  mockUseUsersStore.mockReturnValue({
    teachers,
    loading: false,
    fetchTeachers: mockFetchTeachers,
    deleteUser: mockDeleteUser,
  });
}

const TEACHER: UserProfile = {
  id: 't-1',
  full_name: 'Ana Docente',
  role: 'teacher',
  email: 'ana@example.com',
  created_at: '2024-01-01',
};

function renderPage() {
  return render(<TeachersPage />);
}

function getButton() {
  return screen.queryByRole('button', { name: /Agregarme como profesor/i });
}

describe('TeachersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLinkSelfAsTeacher.mockResolvedValue(undefined);
    mockCompleteOnboarding.mockResolvedValue(undefined);
    mockGetCurrentUser.mockResolvedValue(null);
    mockDeleteUser.mockResolvedValue(undefined);
    setupUsersStore();
  });

  it('muestra el botón cuando el usuario es admin sin membresía de profesor', () => {
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);

    renderPage();

    expect(getButton()).toBeInTheDocument();
  });

  it('no muestra el botón cuando el usuario ya es admin y profesor', () => {
    setupAuthStore([
      { studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' },
      { studio_id: STUDIO_ID, studio_name: 'Studio', role: 'teacher' },
    ]);

    renderPage();

    expect(getButton()).not.toBeInTheDocument();
  });

  it('no muestra el botón cuando el usuario no es admin', () => {
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'teacher' }]);

    renderPage();

    expect(getButton()).not.toBeInTheDocument();
  });

  it('no muestra el botón cuando el usuario no tiene membresías', () => {
    setupAuthStore([]);

    renderPage();

    expect(getButton()).not.toBeInTheDocument();
  });

  it('muestra el botón cuando el usuario es admin y alumno pero no profesor', () => {
    setupAuthStore([
      { studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' },
      { studio_id: STUDIO_ID, studio_name: 'Studio', role: 'student' },
    ]);

    renderPage();

    expect(getButton()).toBeInTheDocument();
  });

  it('muestra el botón cuando el usuario es admin en el estudio actual pero profesor en otro estudio', () => {
    setupAuthStore([
      { studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' },
      { studio_id: 'studio-002', studio_name: 'Otro Studio', role: 'teacher' },
    ]);

    renderPage();

    expect(getButton()).toBeInTheDocument();
  });

  it('llama a linkSelfAsTeacher con el studio actual y completa el onboarding al hacer click', async () => {
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);

    renderPage();
    fireEvent.click(getButton()!);

    await waitFor(() => {
      expect(mockLinkSelfAsTeacher).toHaveBeenCalledWith(STUDIO_ID);
    });
    expect(mockCompleteOnboarding).toHaveBeenCalled();
  });

  it('deshabilita el botón mientras la solicitud está en curso', async () => {
    let resolvePromise: () => void = () => {};
    mockLinkSelfAsTeacher.mockImplementation(
      () => new Promise<void>((resolve) => { resolvePromise = resolve; })
    );

    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);

    renderPage();
    const button = getButton()!;

    fireEvent.click(button);

    expect(button).toBeDisabled();

    resolvePromise();
    await waitFor(() => {
      expect(button).not.toBeDisabled();
    });
  });

  it('muestra éxito, refresca la sesión y actualiza la lista de profesores cuando la solicitud es exitosa', async () => {
    const refreshedUser = { id: 'admin-user', memberships: [{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }, { studio_id: STUDIO_ID, studio_name: 'Studio', role: 'teacher' }] };
    mockGetCurrentUser.mockResolvedValue(refreshedUser);
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);

    renderPage();
    fireEvent.click(getButton()!);

    await waitFor(() => {
      expect(mockShowSuccess).toHaveBeenCalledWith('Ahora sos profesor de este estudio.');
    });
    expect(mockGetCurrentUser).toHaveBeenCalled();
    expect(mockSetUser).toHaveBeenCalledWith(refreshedUser);
    expect(mockFetchTeachers).toHaveBeenCalled();
  });

  it('muestra error cuando la solicitud falla', async () => {
    mockLinkSelfAsTeacher.mockRejectedValueOnce(new Error('Ya sos profesor de este estudio'));
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);

    renderPage();
    fireEvent.click(getButton()!);

    await waitFor(() => {
      expect(mockShowError).toHaveBeenCalledWith('Ya sos profesor de este estudio');
    });
  });

  it('elimina al profesor mediante el store y muestra éxito al confirmar', async () => {
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);
    setupUsersStore([TEACHER]);

    const { container } = renderPage();
    const deleteBtn = container.querySelector('button.icon-btn.text-danger');
    expect(deleteBtn).not.toBeNull();
    fireEvent.click(deleteBtn!);

    expect(screen.getByText('Desvincular Profesor')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }));

    await waitFor(() => {
      expect(mockDeleteUser).toHaveBeenCalledWith('t-1', 'teacher');
    });
    expect(mockShowSuccess).toHaveBeenCalledWith('Profesor desvinculado del estudio.');
  });

  it('muestra error cuando el store rechaza la eliminación', async () => {
    mockDeleteUser.mockRejectedValueOnce(new Error('boom'));
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);
    setupUsersStore([TEACHER]);

    const { container } = renderPage();
    const deleteBtn = container.querySelector('button.icon-btn.text-danger');
    expect(deleteBtn).not.toBeNull();
    fireEvent.click(deleteBtn!);

    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }));

    await waitFor(() => {
      expect(mockShowError).toHaveBeenCalledWith('boom');
    });
    expect(mockDeleteUser).toHaveBeenCalledWith('t-1', 'teacher');
  });

  it('aclara en la confirmación de desvincular profesor que se quitan todos sus roles', () => {
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);
    setupUsersStore([TEACHER]);

    const { container } = renderPage();
    fireEvent.click(container.querySelector('button.icon-btn.text-danger')!);

    expect(screen.getByText(/Se quitarán TODOS sus roles del estudio/)).toBeInTheDocument();
  });

  it('abre el modal de gestión de roles desde la acción del profesor', () => {
    setupAuthStore([{ studio_id: STUDIO_ID, studio_name: 'Studio', role: 'admin' }]);
    setupUsersStore([TEACHER]);

    renderPage();
    fireEvent.click(screen.getByTitle('Gestionar roles'));

    expect(screen.getByRole('heading', { name: 'Gestionar roles' })).toBeInTheDocument();
  });
});
