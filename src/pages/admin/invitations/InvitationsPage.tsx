import { useState } from 'react';
import { Mail, Trash2 } from 'lucide-react';
import { useInvitations } from '@/core/hooks/admin/useInvitations';
import { ConfirmModal, Loader } from '@/ui';
import { Button } from '@/ui/Button';
import { useAlert } from '@/ui/useAlert';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { InvitationEntity, InvitationRole } from '@/core/types/invitations.types';
import './invitations.css';

const ROLE_LABELS: Record<InvitationRole, string> = {
  teacher: 'Profesor',
  student: 'Alumno',
};

function isExpired(invitation: InvitationEntity): boolean {
  return new Date(invitation.expires_at).getTime() <= Date.now();
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString();
}

export function InvitationsPage() {
  const { invitations, loading, error, revokeInvitation, isRevoking } = useInvitations();
  const { showError, showSuccess } = useAlert();
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const confirmRevoke = async () => {
    if (!revokingId || isRevoking) return;
    try {
      await revokeInvitation(revokingId);
      showSuccess('Invitación revocada.');
    } catch (err: unknown) {
      showError(getErrorMessage(err, 'Error al revocar la invitación'));
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="invitations-page admin-page-shell">
      <div className="page-header">
        <div>
          <h1>Invitaciones</h1>
          <p className="text-secondary invitations-header-subtitle">
            Invitaciones pendientes del estudio
          </p>
        </div>
      </div>

      <div className="invitation-list-container">
        {loading ? (
          <div className="invitations-loader-wrapper">
            <Loader text="Cargando invitaciones..." size="medium" />
          </div>
        ) : error ? (
          <div className="empty-state">
            <p>{getErrorMessage(error, 'No se pudieron cargar las invitaciones.')}</p>
          </div>
        ) : invitations.length === 0 ? (
          <div className="empty-state">
            <p>No hay invitaciones pendientes.</p>
          </div>
        ) : (
          invitations.map((invitation) => (
            <div key={invitation.id} className="invitation-card">
              <div className="invitation-card-info">
                <div className="invitation-avatar">
                  <Mail className="text-secondary" size={20} />
                </div>
                <div>
                  <h3 className="invitation-email" title={invitation.email}>
                    {invitation.email}
                  </h3>
                  <div className="invitation-meta">
                    <span className="invitation-role">{ROLE_LABELS[invitation.role]}</span>
                    <span className="text-secondary">
                      Creada el {formatDate(invitation.created_at)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="invitation-card-right">
                <span
                  className={`invitation-badge ${
                    isExpired(invitation) ? 'invitation-badge-expired' : 'invitation-badge-pending'
                  }`}
                >
                  {isExpired(invitation) ? 'Vencida' : 'Pendiente'}
                </span>
                <Button
                  variant="danger"
                  onClick={() => setRevokingId(invitation.id)}
                  title="Revocar invitación"
                  aria-label="Revocar invitación"
                >
                  <Trash2 size={18} />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmModal
        isOpen={!!revokingId}
        title="Revocar Invitación"
        message="¿Revocar esta invitación? El email invitado ya no podrá registrarse con este enlace."
        confirmText="Revocar"
        cancelText="Volver"
        isDestructive={true}
        isBusy={isRevoking}
        onConfirm={confirmRevoke}
        onCancel={() => setRevokingId(null)}
      />
    </div>
  );
}
