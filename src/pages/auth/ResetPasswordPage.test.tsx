import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ResetPasswordPage } from './ResetPasswordPage';

const mockGetCurrentUser = vi.hoisted(() => vi.fn());
const mockUpdatePassword = vi.hoisted(() => vi.fn());
const mockNavigate = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  authService: {
    getCurrentUser: mockGetCurrentUser,
    updatePassword: mockUpdatePassword,
  },
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/reset-password']}>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
}

function fillPasswords(password: string, confirmPassword: string) {
  fireEvent.change(screen.getByPlaceholderText('Nueva contraseña'), {
    target: { value: password },
  });
  fireEvent.change(screen.getByPlaceholderText('Confirmar contraseña'), {
    target: { value: confirmPassword },
  });
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentUser.mockResolvedValue({ id: 'u1', email: 'user@test.com' });
  });

  it('muestra el estado de enlace expirado cuando no hay sesión', async () => {
    mockGetCurrentUser.mockResolvedValueOnce(null);
    renderPage();

    expect(
      await screen.findByText('El enlace expiró o ya fue usado. Pedí uno nuevo.'),
    ).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Nueva contraseña')).not.toBeInTheDocument();
    const loginLink = screen.getByRole('link', { name: 'Volver a iniciar sesión' });
    expect(loginLink).toHaveAttribute('href', '/login');
  });

  it('muestra el formulario cuando hay sesión válida', async () => {
    renderPage();

    expect(await screen.findByPlaceholderText('Nueva contraseña')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Confirmar contraseña')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar nueva contraseña' })).toBeInTheDocument();
  });

  it('valida contraseñas que no coinciden sin llamar a updatePassword', async () => {
    renderPage();
    await screen.findByPlaceholderText('Nueva contraseña');

    fillPasswords('abc12345', 'abc12346');
    fireEvent.submit(document.querySelector('.auth-form')!);

    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();
    expect(mockUpdatePassword).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor si updatePassword falla', async () => {
    mockUpdatePassword.mockRejectedValueOnce(new Error('New password should be different'));
    renderPage();
    await screen.findByPlaceholderText('Nueva contraseña');

    fillPasswords('nuevaClave123', 'nuevaClave123');
    fireEvent.submit(document.querySelector('.auth-form')!);

    expect(await screen.findByText('New password should be different')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('actualiza la contraseña, muestra alerta de éxito y navega a /login', async () => {
    mockUpdatePassword.mockResolvedValueOnce(undefined);
    renderPage();
    await screen.findByPlaceholderText('Nueva contraseña');

    fillPasswords('nuevaClave123', 'nuevaClave123');
    fireEvent.submit(document.querySelector('.auth-form')!);

    await waitFor(() => expect(mockUpdatePassword).toHaveBeenCalledWith('nuevaClave123'));
    expect(
      await screen.findByText(
        'Contraseña actualizada. Ya podés iniciar sesión con tu nueva contraseña.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login'));
  });
});
