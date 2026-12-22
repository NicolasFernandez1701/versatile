import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useForgotPasswordForm } from './useForgotPasswordForm';

const mockResetPasswordForEmail = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  authService: {
    resetPasswordForEmail: mockResetPasswordForEmail,
  },
}));

describe('useForgotPasswordForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inicializa vacío y sin error', () => {
    const { result } = renderHook(() => useForgotPasswordForm());

    expect(result.current.email).toBe('');
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe('');
    expect(result.current.success).toBe(false);
  });

  it('muestra error si el email está vacío', async () => {
    const { result } = renderHook(() => useForgotPasswordForm());

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Por favor completa todos los campos.');
    expect(mockResetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('muestra error si el email es inválido', async () => {
    const { result } = renderHook(() => useForgotPasswordForm());

    act(() => {
      result.current.setEmail('no-es-un-email');
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Ingresá un email válido.');
    expect(mockResetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('solicita el email de recuperación con el redirectTo de /reset-password', async () => {
    mockResetPasswordForEmail.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useForgotPasswordForm());

    act(() => {
      result.current.setEmail('  user@test.com  ');
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockResetPasswordForEmail).toHaveBeenCalledWith(
      'user@test.com',
      `${window.location.origin}/reset-password`,
    );
    expect(result.current.success).toBe(true);
    expect(result.current.error).toBe('');
    expect(result.current.loading).toBe(false);
  });

  it('muestra el error si falla el envío', async () => {
    mockResetPasswordForEmail.mockRejectedValueOnce(new Error('Rate limit exceeded'));
    const { result } = renderHook(() => useForgotPasswordForm());

    act(() => {
      result.current.setEmail('user@test.com');
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Rate limit exceeded');
    expect(result.current.success).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it('limpia error y success al cambiar el email', async () => {
    mockResetPasswordForEmail.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useForgotPasswordForm());

    act(() => {
      result.current.setEmail('user@test.com');
    });
    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.success).toBe(true);

    act(() => {
      result.current.setEmail('otro@test.com');
    });

    expect(result.current.success).toBe(false);
    expect(result.current.error).toBe('');
  });
});
