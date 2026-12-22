import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useResetPasswordForm } from './useResetPasswordForm';

const mockGetCurrentUser = vi.hoisted(() => vi.fn());
const mockUpdatePassword = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  authService: {
    getCurrentUser: mockGetCurrentUser,
    updatePassword: mockUpdatePassword,
  },
}));

function fillPasswords(
  result: { current: ReturnType<typeof useResetPasswordForm> },
  password: string,
  confirmPassword: string,
) {
  act(() => {
    result.current.setPassword(password);
    result.current.setConfirmPassword(confirmPassword);
  });
}

describe('useResetPasswordForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentUser.mockResolvedValue({ id: 'u1', email: 'user@test.com' });
  });

  it('detecta sesión válida al montar', async () => {
    const { result } = renderHook(() => useResetPasswordForm());

    expect(result.current.checkingSession).toBe(true);

    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    expect(result.current.hasSession).toBe(true);
    expect(mockGetCurrentUser).toHaveBeenCalledOnce();
  });

  it('marca hasSession false cuando no hay sesión', async () => {
    mockGetCurrentUser.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useResetPasswordForm());

    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    expect(result.current.hasSession).toBe(false);
  });

  it('marca hasSession false si la verificación de sesión falla', async () => {
    mockGetCurrentUser.mockRejectedValueOnce(new Error('network error'));
    const { result } = renderHook(() => useResetPasswordForm());

    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    expect(result.current.hasSession).toBe(false);
  });

  it('inicializa campos vacíos y sin error', async () => {
    const { result } = renderHook(() => useResetPasswordForm());

    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    expect(result.current.password).toBe('');
    expect(result.current.confirmPassword).toBe('');
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe('');
    expect(result.current.success).toBe(false);
  });

  it('valida campos requeridos', async () => {
    const { result } = renderHook(() => useResetPasswordForm());
    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Por favor completa todos los campos.');
    expect(mockUpdatePassword).not.toHaveBeenCalled();
  });

  it('valida las reglas mínimas de contraseña', async () => {
    const { result } = renderHook(() => useResetPasswordForm());
    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    fillPasswords(result, 'abcdefgh', 'abcdefgh');

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe(
      'La contraseña debe tener al menos 8 caracteres, una letra y un número.',
    );
    expect(mockUpdatePassword).not.toHaveBeenCalled();
  });

  it('valida que las contraseñas coincidan', async () => {
    const { result } = renderHook(() => useResetPasswordForm());
    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    fillPasswords(result, 'abc12345', 'abc12346');

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Las contraseñas no coinciden.');
    expect(mockUpdatePassword).not.toHaveBeenCalled();
  });

  it('actualiza la contraseña y marca success', async () => {
    mockUpdatePassword.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useResetPasswordForm());
    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    fillPasswords(result, 'nuevaClave123', 'nuevaClave123');

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockUpdatePassword).toHaveBeenCalledWith('nuevaClave123');
    expect(result.current.success).toBe(true);
    expect(result.current.error).toBe('');
    expect(result.current.loading).toBe(false);
  });

  it('muestra el error del servidor si updatePassword falla', async () => {
    mockUpdatePassword.mockRejectedValueOnce(new Error('El enlace expiró'));
    const { result } = renderHook(() => useResetPasswordForm());
    await waitFor(() => expect(result.current.checkingSession).toBe(false));

    fillPasswords(result, 'nuevaClave123', 'nuevaClave123');

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('El enlace expiró');
    expect(result.current.success).toBe(false);
    expect(result.current.loading).toBe(false);
  });
});
