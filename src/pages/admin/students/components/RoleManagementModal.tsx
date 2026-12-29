import { useState } from 'react';
import { Modal, ConfirmModal, Loader } from '@/ui';
import { useMemberRoles } from '@/core/hooks/admin/useMemberRoles';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { Role } from '@/core/types/auth.types';
import type { ManageableRole } from '@/core/types/users.types';
import type { RoleManagementModalProps } from './RoleManagementModal.types';
import './RoleManagementModal.css';

const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  teacher: 'Profesor',
  student: 'Alumno',
};

const MANAGEABLE_ROLES: ManageableRole[] = ['teacher', 'student'];

const ADD_SUCCESS_MESSAGES: Record<ManageableRole, string> = {
  teacher: 'Rol Profesor agregado.',
  student: 'Rol Alumno agregado.',
};

const REMOVE_SUCCESS_MESSAGES: Record<ManageableRole, string> = {
  teacher: 'Rol Profesor quitado.',
  student: 'Rol Alumno quitado.',
};

export function RoleManagementModal({
  isOpen,
  onClose,
  studioId,
  memberId,
  memberName,
  onSuccess,
  onError,
}: RoleManagementModalProps) {
  const { roles, loadingRoles, pendingAction, addRole, removeRole } = useMemberRoles({
    studioId,
    userId: memberId,
    isOpen,
  });
  const [removalCandidate, setRemovalCandidate] = useState<ManageableRole | null>(null);

  const isBusy = pendingAction !== null;
  const hasAdminRole = roles.includes('admin');

  const handleClose = () => {
    setRemovalCandidate(null);
    onClose();
  };

  const handleAdd = async (role: ManageableRole) => {
    try {
      await addRole(role);
      onSuccess(ADD_SUCCESS_MESSAGES[role]);
    } catch (err: unknown) {
      onError(getErrorMessage(err, 'No se pudo agregar el rol'));
    }
  };

  const handleSwitch = (role: ManageableRole) => {
    if (isBusy || loadingRoles) return;
    const isActive = roles.includes(role);
    if (isActive) {
      // Guardrail: the last remaining role can never be removed here.
      if (roles.length <= 1) return;
      setRemovalCandidate(role);
      return;
    }
    void handleAdd(role);
  };

  const handleConfirmRemoval = async () => {
    const role = removalCandidate;
    if (!role || isBusy) return;
    try {
      await removeRole(role);
      onSuccess(REMOVE_SUCCESS_MESSAGES[role]);
    } catch (err: unknown) {
      onError(getErrorMessage(err, 'No se pudo quitar el rol'));
    } finally {
      setRemovalCandidate(null);
    }
  };

  const removalTitle = removalCandidate ? `Quitar rol de ${ROLE_LABELS[removalCandidate]}` : '';
  const removalMessage =
    removalCandidate === 'teacher'
      ? `¿Quitar el rol de Profesor a ${memberName}? Sus clases asignadas quedarán sin profesor.`
      : `¿Quitar el rol de Alumno a ${memberName}? Perderá el acceso como alumno del estudio.`;

  return (
    <>
      <Modal isOpen={isOpen} onClose={handleClose} title="Gestionar roles" maxWidth="480px">
        <div className="role-management">
          <p className="role-management__member">{memberName}</p>

          {loadingRoles ? (
            <div className="role-management__loading">
              <Loader text="Cargando roles..." size="small" />
            </div>
          ) : (
            <div className="role-management__list">
              {hasAdminRole && (
                <div className="role-management__item">
                  <div className="role-management__row">
                    <span className="role-management__label">{ROLE_LABELS.admin}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={true}
                      aria-label={`Rol ${ROLE_LABELS.admin}`}
                      className="role-switch role-switch--on"
                      disabled
                    >
                      <span className="role-switch__thumb" />
                    </button>
                  </div>
                  <p className="role-management__note">
                    El rol Administrador no se puede modificar desde aquí.
                  </p>
                </div>
              )}

              {MANAGEABLE_ROLES.map((role) => {
                const isActive = roles.includes(role);
                const isLastRole = isActive && roles.length <= 1;
                const disabled = isBusy || loadingRoles || isLastRole;
                return (
                  <div key={role} className="role-management__item">
                    <div className="role-management__row">
                      <span className="role-management__label">{ROLE_LABELS[role]}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        aria-label={`Rol ${ROLE_LABELS[role]}`}
                        className={`role-switch ${isActive ? 'role-switch--on' : ''}`.trim()}
                        disabled={disabled}
                        onClick={() => handleSwitch(role)}
                      >
                        <span className="role-switch__thumb" />
                      </button>
                    </div>

                    {isLastRole && (
                      <p className="role-management__hint">
                        Un miembro no puede quedar sin roles. Asignale otro rol antes de quitar este.
                      </p>
                    )}

                    {role === 'teacher' && isActive && (
                      <p className="role-management__warning">
                        Si quitás el rol de Profesor, sus clases asignadas quedarán sin profesor.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmModal
        isOpen={removalCandidate !== null}
        title={removalTitle}
        message={removalMessage}
        confirmText="Quitar rol"
        cancelText="Cancelar"
        isDestructive={true}
        isBusy={isBusy}
        onConfirm={() => void handleConfirmRemoval()}
        onCancel={() => setRemovalCandidate(null)}
      />
    </>
  );
}
