import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invitationsService } from './invitations.service';

// ──────────────────────────────────────────────
// 1. Mock de dependencias
// ──────────────────────────────────────────────

const { mockFrom } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
}));

vi.mock('./supabase', () => ({
  supabase: { from: mockFrom },
}));

// ──────────────────────────────────────────────
// 2. Datos de prueba
// ──────────────────────────────────────────────

const mockInvitations = [
  {
    id: 'inv-001',
    email: 'nuevo@ejemplo.com',
    studio_id: 'studio-001',
    role: 'student',
    created_by: 'admin-001',
    created_at: '2026-01-01T00:00:00Z',
    expires_at: '2026-01-08T00:00:00Z',
    consumed_at: null,
  },
];

describe('invitationsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockReset();
  });

  // ────────────────────────────────────────────
  // getPendingInvitations
  // ────────────────────────────────────────────
  describe('getPendingInvitations', () => {
    it('debería listar solo las invitaciones no consumidas', async () => {
      const isMock = vi.fn(() => ({
        order: vi.fn().mockResolvedValue({ data: mockInvitations, error: null }),
      }));
      const selectMock = vi.fn(() => ({ is: isMock }));
      mockFrom.mockReturnValue({ select: selectMock });

      const result = await invitationsService.getPendingInvitations();

      expect(result).toEqual(mockInvitations);
      expect(mockFrom).toHaveBeenCalledWith('studio_invitations');
      expect(selectMock).toHaveBeenCalledWith(
        'id, email, studio_id, role, created_by, created_at, expires_at, consumed_at',
      );
      expect(isMock).toHaveBeenCalledWith('consumed_at', null);
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          is: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: null, error: new Error('Error DB') }),
          })),
        })),
      });

      await expect(invitationsService.getPendingInvitations()).rejects.toThrow('Error DB');
    });
  });

  // ────────────────────────────────────────────
  // revokeInvitation
  // ────────────────────────────────────────────
  describe('revokeInvitation', () => {
    function setupDelete(result: { data: unknown; error: unknown }) {
      const selectMock = vi.fn().mockResolvedValue(result);
      const eqMock = vi.fn(() => ({ select: selectMock }));
      const deleteMock = vi.fn(() => ({ eq: eqMock }));
      mockFrom.mockReturnValue({ delete: deleteMock });
      return { deleteMock, eqMock, selectMock };
    }

    it('debería revocar una invitación por id', async () => {
      const { eqMock, selectMock } = setupDelete({ data: [{ id: 'inv-001' }], error: null });

      await invitationsService.revokeInvitation('inv-001');

      expect(mockFrom).toHaveBeenCalledWith('studio_invitations');
      expect(eqMock).toHaveBeenCalledWith('id', 'inv-001');
      expect(selectMock).toHaveBeenCalledWith('id');
    });

    it('debería lanzar error cuando la RLS filtra el delete (0 filas afectadas)', async () => {
      setupDelete({ data: [], error: null });

      await expect(invitationsService.revokeInvitation('inv-999')).rejects.toThrow(
        'No se revocó ninguna invitación (permisos insuficientes o ya no existe)',
      );
    });

    it('debería propagar el error de la base de datos', async () => {
      setupDelete({ data: null, error: new Error('Error al revocar') });

      await expect(invitationsService.revokeInvitation('inv-001')).rejects.toThrow(
        'Error al revocar',
      );
    });
  });
});
