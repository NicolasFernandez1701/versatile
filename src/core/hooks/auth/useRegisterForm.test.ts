import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useRegisterForm } from './useRegisterForm';

const mockRegister = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  authService: {
    register: mockRegister,
  },
}));

const validFields = {
  email: 'invitado@test.com',
  fullName: 'Juan Pérez',
  password: 'abc12345',
  confirmPassword: 'abc12345',
};

function fillValidFields(
  result: { current: ReturnType<typeof useRegisterForm> },
  overrides: Partial<typeof validFields> = {},
) {
  const fields = { ...validFields, ...overrides };
  act(() => {
    result.current.setEmail(fields.email);
    result.current.setFullName(fields.fullName);
    result.current.setPassword(fields.password);
    result.current.setConfirmPassword(fields.confirmPassword);
  });
}

describe('useRegisterForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inicializa el email desde initialEmail y el resto vacío', () => {
    const { result } = renderHook(() =>
      useRegisterForm({ initialEmail: 'invitado@test.com' }),
    );

    expect(result.current.email).toBe('invitado@test.com');
    expect(result.current.fullName).toBe('');
    expect(result.current.password).toBe('');
    expect(result.current.confirmPassword).toBe('');
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe('');
    expect(result.current.success).toBe(false);
    expect(result.current.signedIn).toBe(false);
    expect(result.current.alreadyRegistered).toBe(false);
  });

  it('actualiza los campos del formulario', () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result);

    expect(result.current.email).toBe('invitado@test.com');
    expect(result.current.fullName).toBe('Juan Pérez');
    expect(result.current.password).toBe('abc12345');
    expect(result.current.confirmPassword).toBe('abc12345');
  });

  it('muestra error de campos requeridos y no llama a register', async () => {
    const { result } = renderHook(() => useRegisterForm());

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Por favor completa todos los campos.');
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error si el nombre completo es solo espacios', async () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result, { fullName: '   ' });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Por favor completa todos los campos.');
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error si el email es inválido', async () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result, { email: 'no-es-un-email' });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Ingresá un email válido.');
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error si la contraseña tiene menos de 8 caracteres', async () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result, { password: 'abc123', confirmPassword: 'abc123' });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe(
      'La contraseña debe tener al menos 8 caracteres, una letra y un número.',
    );
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error si la contraseña no tiene números', async () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result, { password: 'abcdefgh', confirmPassword: 'abcdefgh' });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe(
      'La contraseña debe tener al menos 8 caracteres, una letra y un número.',
    );
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error si la contraseña no tiene letras', async () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result, { password: '12345678', confirmPassword: '12345678' });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe(
      'La contraseña debe tener al menos 8 caracteres, una letra y un número.',
    );
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error si las contraseñas no coinciden', async () => {
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result, { confirmPassword: 'abc12346' });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe('Las contraseñas no coinciden.');
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('registra y marca success cuando signUp no devuelve sesión', async () => {
    mockRegister.mockResolvedValueOnce({ user: { id: 'u1' }, session: null });
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result);

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockRegister).toHaveBeenCalledWith({
      email: 'invitado@test.com',
      password: 'abc12345',
      full_name: 'Juan Pérez',
    });
    expect(result.current.success).toBe(true);
    expect(result.current.signedIn).toBe(false);
    expect(result.current.error).toBe('');
    expect(result.current.loading).toBe(false);
  });

  it('marca signedIn cuando signUp devuelve sesión', async () => {
    mockRegister.mockResolvedValueOnce({
      user: { id: 'u1' },
      session: { access_token: 'token' },
    });
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result);

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.signedIn).toBe(true);
    expect(result.current.success).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('muestra verbatim el error del trigger de invitación', async () => {
    const message = 'Solo se puede registrarse con una invitación pendiente para este email.';
    mockRegister.mockRejectedValueOnce(new Error(message));
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result);

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe(message);
    expect(result.current.alreadyRegistered).toBe(false);
    expect(result.current.success).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it('muestra verbatim el error de email ya registrado y marca alreadyRegistered', async () => {
    const message = 'A user with this email address has already been registered';
    mockRegister.mockRejectedValueOnce(new Error(message));
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result);

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.error).toBe(message);
    expect(result.current.alreadyRegistered).toBe(true);
    expect(result.current.success).toBe(false);
  });

  it('mantiene loading en true mientras registra y lo apaga al terminar', async () => {
    let resolveRegister: (value: unknown) => void = () => {};
    mockRegister.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRegister = resolve;
        }),
    );
    const { result } = renderHook(() => useRegisterForm());

    fillValidFields(result);

    act(() => {
      void result.current.handleSubmit();
    });

    await waitFor(() => expect(result.current.loading).toBe(true));

    act(() => {
      resolveRegister({ user: { id: 'u1' }, session: null });
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
  });
});
