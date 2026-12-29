import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RoleManagementModal } from './RoleManagementModal';
import type { Role } from '@/core/types/auth.types';

const mockUseMemberRoles = vi.hoisted(() => vi.fn());

vi.mock('@/core/hooks/admin/useMemberRoles', () => ({
  useMemberRoles: mockUseMemberRoles,
}));

interface MockHookState {
  roles: Role[];
  loadingRoles: boolean;
  pendingAction: { type: 'add' | 'remove'; role: 'teacher' | 'student' } | null;
  error: string | null;
  addRole: ReturnType<typeof vi.fn>;
  removeRole: ReturnType<typeof vi.fn>;
  reloadRoles: ReturnType<typeof vi.fn>;
}

const mockAddRole = vi.fn();
const mockRemoveRole = vi.fn();

function setupHook(roles: Role[] = ['student'], overrides: Partial<MockHookState> = {}) {
  const state: MockHookState = {
    roles,
    loadingRoles: false,
    pendingAction: null,
    error: null,
    addRole: mockAddRole,
    removeRole: mockRemoveRole,
    reloadRoles: vi.fn(),
    ...overrides,
  };
  mockUseMemberRoles.mockReturnValue(state);
}

const onSuccess = vi.fn();
const onError = vi.fn();
const onClose = vi.fn();

function renderModal() {
  return render(
    <RoleManagementModal
      isOpen={true}
      onClose={onClose}
      studioId="studio-001"
      memberId="user-001"
      memberName="Ana Pérez"
      onSuccess={onSuccess}
      onError={onError}
    />,
  );
}

describe('RoleManagementModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAddRole.mockResolvedValue(undefined);
    mockRemoveRole.mockResolvedValue(undefined);
    setupHook(['student']);
  });

  it('muestra los roles actuales como switches', () => {
    setupHook(['teacher', 'student']);
    renderModal();

    expect(screen.getByRole('heading', { name: 'Gestionar roles' })).toBeInTheDocument();
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Rol Profesor' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Rol Alumno' })).toBeChecked();
  });

  it('agrega un rol ausente al activar su switch', async () => {
    setupHook(['student']);
    renderModal();

    const teacherSwitch = screen.getByRole('switch', { name: 'Rol Profesor' });
    expect(teacherSwitch).not.toBeChecked();

    fireEvent.click(teacherSwitch);

    await waitFor(() => expect(mockAddRole).toHaveBeenCalledWith('teacher'));
    expect(onSuccess).toHaveBeenCalledWith('Rol Profesor agregado.');
    expect(mockRemoveRole).not.toHaveBeenCalled();
  });

  it('muestra el error del hook cuando falla el agregado', async () => {
    mockAddRole.mockRejectedValueOnce(new Error('El miembro ya tiene ese rol en el estudio'));
    setupHook(['student']);
    renderModal();

    fireEvent.click(screen.getByRole('switch', { name: 'Rol Profesor' }));

    await waitFor(() =>
      expect(onError).toHaveBeenCalledWith('El miembro ya tiene ese rol en el estudio'),
    );
  });

  it('pide confirmación y quita el rol al confirmar', async () => {
    setupHook(['teacher', 'student']);
    renderModal();

    fireEvent.click(screen.getByRole('switch', { name: 'Rol Alumno' }));

    expect(screen.getByText('Quitar rol de Alumno')).toBeInTheDocument();
    expect(mockRemoveRole).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar rol' }));

    await waitFor(() => expect(mockRemoveRole).toHaveBeenCalledWith('student'));
    expect(onSuccess).toHaveBeenCalledWith('Rol Alumno quitado.');
  });

  it('deshabilita quitar el único rol y explica que el miembro no puede quedar sin roles', () => {
    setupHook(['student']);
    renderModal();

    const studentSwitch = screen.getByRole('switch', { name: 'Rol Alumno' });
    expect(studentSwitch).toBeDisabled();
    expect(
      screen.getByText('Un miembro no puede quedar sin roles. Asignale otro rol antes de quitar este.'),
    ).toBeInTheDocument();

    fireEvent.click(studentSwitch);
    expect(mockRemoveRole).not.toHaveBeenCalled();
    expect(screen.queryByText('Quitar rol de Alumno')).not.toBeInTheDocument();
  });

  it('permite quitar un rol si el miembro conserva otro (incluido admin)', () => {
    setupHook(['admin', 'student']);
    renderModal();

    expect(screen.getByRole('switch', { name: 'Rol Alumno' })).not.toBeDisabled();
  });

  it('advierte inline y en la confirmación que quitar Profesor desasigna sus clases', async () => {
    setupHook(['teacher', 'student']);
    renderModal();

    expect(
      screen.getByText('Si quitás el rol de Profesor, sus clases asignadas quedarán sin profesor.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Rol Profesor' }));

    expect(screen.getByText('Quitar rol de Profesor')).toBeInTheDocument();
    expect(
      screen.getByText(/Sus clases asignadas quedarán sin profesor/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar rol' }));
    await waitFor(() => expect(mockRemoveRole).toHaveBeenCalledWith('teacher'));
    expect(onSuccess).toHaveBeenCalledWith('Rol Profesor quitado.');
  });

  it('muestra el rol Admin como solo lectura y deshabilitado con una nota', () => {
    setupHook(['admin', 'teacher']);
    renderModal();

    const adminSwitch = screen.getByRole('switch', { name: 'Rol Administrador' });
    expect(adminSwitch).toBeChecked();
    expect(adminSwitch).toBeDisabled();
    expect(
      screen.getByText('El rol Administrador no se puede modificar desde aquí.'),
    ).toBeInTheDocument();

    fireEvent.click(adminSwitch);
    expect(mockAddRole).not.toHaveBeenCalled();
    expect(mockRemoveRole).not.toHaveBeenCalled();
  });

  it('deshabilita los switches mientras hay una operación en curso', () => {
    setupHook(['student'], { pendingAction: { type: 'add', role: 'teacher' } });
    renderModal();

    expect(screen.getByRole('switch', { name: 'Rol Profesor' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Rol Alumno' })).toBeDisabled();
  });
});
