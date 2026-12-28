import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { InvitationsPage } from './InvitationsPage';
import type { InvitationEntity } from '@/core/types/invitations.types';

// --- Hoisted mocks ---

const mockGetPendingInvitations = vi.hoisted(() => vi.fn());
const mockRevokeInvitation = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  invitationsService: {
    getPendingInvitations: mockGetPendingInvitations,
    revokeInvitation: mockRevokeInvitation,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({
    showAlert: vi.fn(),
    showError: mockShowError,
    showSuccess: mockShowSuccess,
  }),
}));

// --- Test fixtures ---

const INVITATION: InvitationEntity = {
  id: 'inv-001',
  email: 'nuevo@ejemplo.com',
  studio_id: 'studio-001',
  role: 'student',
  created_by: 'admin-001',
  created_at: '2026-01-01T00:00:00Z',
  expires_at: '2099-01-08T00:00:00Z',
  consumed_at: null,
};

function renderPage() {
  return render(<InvitationsPage />);
}

describe('InvitationsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPendingInvitations.mockResolvedValue([INVITATION]);
    mockRevokeInvitation.mockResolvedValue(undefined);
  });

  it('lista las invitaciones pendientes con email, rol y estado', async () => {
    renderPage();

    expect(await screen.findByText('nuevo@ejemplo.com')).toBeInTheDocument();
    expect(screen.getByText('Alumno')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('muestra el estado vacío cuando no hay invitaciones pendientes', async () => {
    mockGetPendingInvitations.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText('No hay invitaciones pendientes.')).toBeInTheDocument();
  });

  it('muestra el error de carga si falla la consulta', async () => {
    mockGetPendingInvitations.mockRejectedValue(new Error('Error DB'));

    renderPage();

    expect(await screen.findByText('Error DB')).toBeInTheDocument();
  });

  it('abre la confirmación al pedir revocar una invitación', async () => {
    renderPage();

    await screen.findByText('nuevo@ejemplo.com');
    fireEvent.click(screen.getByTitle('Revocar invitación'));

    expect(screen.getByText('Revocar Invitación')).toBeInTheDocument();
  });

  it('al confirmar revoca la invitación y refresca la lista', async () => {
    renderPage();

    await screen.findByText('nuevo@ejemplo.com');
    fireEvent.click(screen.getByTitle('Revocar invitación'));
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }));

    await waitFor(() => expect(mockRevokeInvitation).toHaveBeenCalledWith('inv-001'));
    await waitFor(() => expect(mockShowSuccess).toHaveBeenCalled());
    expect(mockGetPendingInvitations).toHaveBeenCalledTimes(2);
  });

  it('reporta éxito aunque el refetch posterior falle (la revocación ya ocurrió)', async () => {
    mockGetPendingInvitations
      .mockResolvedValueOnce([INVITATION])
      .mockRejectedValueOnce(new Error('red caída'));

    renderPage();

    await screen.findByText('nuevo@ejemplo.com');
    fireEvent.click(screen.getByTitle('Revocar invitación'));
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }));

    await waitFor(() => expect(mockShowSuccess).toHaveBeenCalledWith('Invitación revocada.'));
    expect(mockShowError).not.toHaveBeenCalled();
  });

  it('muestra Vencida para una invitación con expires_at pasado', async () => {
    mockGetPendingInvitations.mockResolvedValue([
      { ...INVITATION, expires_at: '2020-01-01T00:00:00Z' },
    ]);

    renderPage();

    expect(await screen.findByText('Vencida')).toBeInTheDocument();
  });

  it('muestra el error si la revocación falla', async () => {
    mockRevokeInvitation.mockRejectedValue(
      new Error('No se revocó ninguna invitación (permisos insuficientes o ya no existe)'),
    );

    renderPage();

    await screen.findByText('nuevo@ejemplo.com');
    fireEvent.click(screen.getByTitle('Revocar invitación'));
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }));

    await waitFor(() =>
      expect(mockShowError).toHaveBeenCalledWith(
        'No se revocó ninguna invitación (permisos insuficientes o ya no existe)',
      ),
    );
  });
});
