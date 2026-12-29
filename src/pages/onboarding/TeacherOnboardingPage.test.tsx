import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TeacherOnboardingPage } from './TeacherOnboardingPage';

const mockGetSpecialties = vi.hoisted(() => vi.fn());
const mockSaveTeacherOnboardingDetails = vi.hoisted(() => vi.fn());
const mockUpdatePassword = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockUseAuthStore = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    getSpecialties: mockGetSpecialties,
    saveTeacherOnboardingDetails: mockSaveTeacherOnboardingDetails,
    updatePassword: mockUpdatePassword,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showError: mockShowError }),
}));

vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (state: ReturnType<typeof mockUseAuthStore>) => unknown) => {
      const state = mockUseAuthStore();
      if (typeof selector === 'function') return selector(state);
      return state;
    },
    { getState: () => mockUseAuthStore() },
  ),
}));

describe('TeacherOnboardingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSpecialties.mockResolvedValue([
      { id: 'spec-001', name: 'Yoga' },
      { id: 'spec-002', name: 'Pilates' },
    ]);
    mockSaveTeacherOnboardingDetails.mockResolvedValue(undefined);
    mockUseAuthStore.mockReturnValue({ user: { id: 'teacher-001' } });
  });

  it('starts on step 1 with personal data and renders no password inputs', () => {
    const { container } = render(<TeacherOnboardingPage />);

    expect(screen.getByText('1. Datos Personales')).toBeInTheDocument();
    expect(screen.getByText('Paso 1 de 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Dirección')).toBeInTheDocument();
    expect(screen.queryByText(/contraseña/i)).not.toBeInTheDocument();
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(container.querySelector('.progress-bar')).toHaveStyle({ width: '50%' });
  });

  it('advances from personal data to specialties (step 2 of 2) and completes the progress bar', async () => {
    const { container } = render(<TeacherOnboardingPage />);

    fireEvent.change(screen.getByLabelText('Dirección'), {
      target: { value: 'Av. Siempre Viva 123' },
    });
    fireEvent.change(screen.getByLabelText('Fecha de Nacimiento (DD/MM/AAAA)'), {
      target: { value: '25/10/1990' },
    });
    fireEvent.click(screen.getByText('Siguiente'));

    await waitFor(() => expect(screen.getByText('2. Especialidades')).toBeInTheDocument());

    expect(screen.getByText('Paso 2 de 2')).toBeInTheDocument();
    expect(screen.getByText('Finalizar Perfil')).toBeInTheDocument();
    expect(container.querySelector('.progress-bar')).toHaveStyle({ width: '100%' });
    expect(await screen.findByText('Yoga')).toBeInTheDocument();
    expect(screen.queryByText(/contraseña/i)).not.toBeInTheDocument();
    expect(mockUpdatePassword).not.toHaveBeenCalled();
    expect(mockShowError).not.toHaveBeenCalled();
  });
});
