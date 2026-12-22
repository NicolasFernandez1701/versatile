import React, { useState } from 'react';
import { Check } from 'lucide-react';

import { useTeacherForm } from '@/core/hooks/shared/useTeacherForm';
import { Modal, Input, Button } from '@/ui';

import type { TeacherFormModalProps } from '@/core/types/users.types';

export function TeacherFormModal({ isOpen, onClose, onSuccess, initialData }: TeacherFormModalProps) {
  const {
    fullName,
    email,
    phone,
    loading,
    error,
    invitationLink,
    setField,
    handleSubmit,
    dismissInvitation,
  } = useTeacherForm({ initialData, onSuccess });

  const isEditing = !!initialData;
  const [copied, setCopied] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSubmit();
  };

  const handleCopyLink = async () => {
    if (!invitationLink) return;
    try {
      await navigator.clipboard.writeText(invitationLink);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleClose = () => {
    if (invitationLink) {
      dismissInvitation();
    }
    onClose();
  };

  if (invitationLink) {
    return (
      <Modal isOpen={isOpen} onClose={handleClose} title="Invitación Creada" maxWidth="600px">
        <div className="invitation-success">
          <h3 className="invitation-success__title">Invitación creada</h3>
          <p className="text-secondary">
            Compartí este enlace con la persona invitada para que complete su registro:
          </p>
          <div className="invitation-success__link">
            <code>{invitationLink}</code>
          </div>
          <div className="invitation-success__actions">
            <Button type="button" variant="secondary" onClick={handleCopyLink}>
              {copied ? 'Enlace copiado' : 'Copiar enlace'}
            </Button>
            <Button type="button" variant="primary" onClick={handleClose}>
              Cerrar
            </Button>
          </div>
          <p className="text-secondary invitation-success__note">
            El nombre y el teléfono se podrán editar cuando la persona complete su registro.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEditing ? "Editar Profesor" : "Registrar Nuevo Profesor"} maxWidth="600px">
      <form onSubmit={onSubmit} className="standard-form">
        <h3 style={{ marginBottom: '1rem', color: 'var(--primary-color)' }}>Datos de Acceso</h3>

        <Input
          label="Nombre Completo"
          type="text"
          value={fullName}
          onChange={(e) => setField('fullName', e.target.value)}
          required
        />

        <Input
          label="Correo Electrónico"
          type="email"
          value={email}
          onChange={(e) => setField('email', e.target.value)}
          required
          readOnly={isEditing}
        />

        {isEditing && (
          <p
            className="text-secondary"
            style={{ fontSize: '0.85rem', marginTop: '-0.5rem', marginBottom: '1rem' }}
          >
            El correo electrónico se gestiona a nivel de autenticación y no se puede modificar
            desde acá.
          </p>
        )}

        <Input
          label="Teléfono"
          type="tel"
          value={phone}
          onChange={(e) => setField('phone', e.target.value)}
        />

        {!isEditing && (
          <p
            className="text-secondary"
            style={{ fontSize: '0.85rem', marginTop: '-0.5rem', marginBottom: '1rem' }}
          >
            Se creará una invitación para este correo electrónico. El nombre y el teléfono se
            podrán editar cuando la persona complete su registro.
          </p>
        )}

        {error && <div className="error-message">{error}</div>}

        <div
          className="form-actions"
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-color)',
            marginTop: '1.5rem'
          }}
        >
          <Button type="submit" variant="primary" loading={loading}>
            <Check size={20} /> {loading ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
