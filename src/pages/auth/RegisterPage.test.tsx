import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RegisterPage } from './RegisterPage';

const mockRegister = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  authService: {
    register: mockRegister,
  },
}));

function renderPage(initialEntry = '/register?email=invitado%40test.com') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<div>Inicio de la app</div>} />
        <Route path="/login" element={<div>Página de login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fillForm({
  email = 'invitado@test.com',
  fullName = 'Juan Pérez',
  password = 'abc12345',
  confirmPassword = 'abc12345',
}: Partial<{
  email: string;
  fullName: string;
  password: string;
  confirmPassword: string;
}> = {}) {
  fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('Nombre completo'), {
    target: { value: fullName },
  });
  fireEvent.change(screen.getByPlaceholderText('Contraseña'), { target: { value: password } });
  fireEvent.change(screen.getByPlaceholderText('Confirmar contraseña'), {
    target: { value: confirmPassword },
  });
}

function submitForm() {
  fireEvent.submit(document.querySelector('.auth-form')!);
}

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('precarga el email desde el query param', () => {
    renderPage('/register?email=invitado%40test.com');

    expect(screen.getByPlaceholderText('Email')).toHaveValue('invitado@test.com');
    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Contraseña')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Confirmar contraseña')).toBeInTheDocument();
  });

  it('muestra error de campos requeridos sin llamar a register', () => {
    renderPage();

    submitForm();

    expect(screen.getByText('Por favor completa todos los campos.')).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra error de email inválido y contraseñas que no coinciden', async () => {
    renderPage();

    fillForm({ email: 'no-es-un-email' });
    submitForm();
    expect(screen.getByText('Ingresá un email válido.')).toBeInTheDocument();

    fillForm({
      email: 'invitado@test.com',
      password: 'abc12345',
      confirmPassword: 'abc12346',
    });
    submitForm();
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();

    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('muestra el estado de éxito cuando signUp no devuelve sesión', async () => {
    mockRegister.mockResolvedValueOnce({ user: { id: 'u1' }, session: null });
    renderPage();

    fillForm();
    submitForm();

    expect(
      await screen.findByText(
        '¡Listo! Revisá tu casilla (y spam) para confirmar tu email. Después volvés acá y entrás con tu clave.',
      ),
    ).toBeInTheDocument();
    expect(mockRegister).toHaveBeenCalledWith({
      email: 'invitado@test.com',
      password: 'abc12345',
      full_name: 'Juan Pérez',
    });
  });

  it('navega al inicio de la app cuando signUp devuelve sesión', async () => {
    mockRegister.mockResolvedValueOnce({
      user: { id: 'u1' },
      session: { access_token: 'token' },
    });
    renderPage();

    fillForm();
    submitForm();

    expect(await screen.findByText('Inicio de la app')).toBeInTheDocument();
  });

  it('muestra verbatim el error del trigger de invitación pendiente', async () => {
    const message = 'Solo se puede registrarse con una invitación pendiente para este email.';
    mockRegister.mockRejectedValueOnce(new Error(message));
    renderPage();

    fillForm();
    submitForm();

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('muestra verbatim el error de ya registrado con un link a /login', async () => {
    const message = 'A user with this email address has already been registered';
    mockRegister.mockRejectedValueOnce(new Error(message));
    renderPage();

    fillForm();
    submitForm();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText('Ya existe una cuenta con este email.')).toBeInTheDocument();
    const hintLink = screen.getByRole('link', { name: 'Iniciá sesión' });
    expect(hintLink).toHaveAttribute('href', '/login');
  });

  it('mantiene un link de vuelta a /login para usuarios existentes', () => {
    renderPage();

    const loginLink = screen.getByRole('link', { name: 'Volver a iniciar sesión' });
    expect(loginLink).toHaveAttribute('href', '/login');
  });

  it('deshabilita el submit mientras envía el formulario', async () => {
    mockRegister.mockImplementationOnce(() => new Promise(() => {}));
    renderPage();

    fillForm();
    submitForm();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeDisabled(),
    );
  });
});
