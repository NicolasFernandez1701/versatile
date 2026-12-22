import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useUsersStore } from '@/core/store/useUsersStore';
import { useStudentForm } from '@/core/hooks/shared/useStudentForm';
import { formatCurrency } from '@/core/utils/formatCurrency';
import { Modal, Input, Button, Select } from '@/ui';
import type { StudentFormModalProps } from '@/core/types/users.types';

export function StudentFormModal({ isOpen, onClose, studentId, onSuccess }: StudentFormModalProps) {
  const isEditing = !!studentId;
  const { students } = useUsersStore();

  const initialData = studentId ? students.find((s) => s.id === studentId) ?? null : null;

  const {
    fullName,
    email,
    phone,
    promoDiscountPct,
    promoExpirationDate,
    availablePlans,
    plansLoading,
    planId,
    setPlanId,
    loading,
    error,
    invitationLink,
    setField,
    handleSubmit,
    dismissInvitation,
  } = useStudentForm({ initialData, onSuccess });

  const [copied, setCopied] = useState(false);

  const planOptions = [
    { value: '', label: 'Sin plan seleccionado' },
    ...availablePlans.map((plan) => ({
      value: plan.id,
      label: `${plan.name} - ${formatCurrency(plan.price)}`,
    })),
  ];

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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Editar Alumno' : 'Registrar Nuevo Alumno'}
      maxWidth="600px"
    >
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

        {isEditing && (
          <>
            <h3 style={{ marginTop: '2rem', marginBottom: '1rem', color: 'var(--primary-color)' }}>
              Plan
            </h3>

            <Select
              label="Plan"
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              options={planOptions}
              disabled={plansLoading}
            />

            <div
              style={{
                background: 'rgba(241, 196, 15, 0.1)',
                padding: '1rem',
                borderRadius: '8px',
                marginBottom: '1.5rem',
                border: '1px solid rgba(241, 196, 15, 0.4)'
              }}
            >
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                <strong>Importante:</strong> asignar un plan desde acá{' '}
                <strong>no registra ningún pago</strong>. El cobro debe registrarse por separado
                desde Finanzas.
              </p>
              <Link
                to="/admin/finances"
                style={{ display: 'inline-block', marginTop: '0.5rem', color: 'var(--primary-color)' }}
              >
                Ir a Finanzas → Registrar Cobro
              </Link>
            </div>

            <h3 style={{ marginTop: '2rem', marginBottom: '1rem', color: 'var(--primary-color)' }}>
              Promociones
            </h3>

            <div className="form-group" style={{ display: 'flex', gap: '1rem', marginBottom: 0 }}>
              <div style={{ flex: 1, marginBottom: 0 }}>
                <Input
                  label="Descuento Promocional (%)"
                  type="number"
                  min="0"
                  max="100"
                  value={promoDiscountPct}
                  onChange={(e) => setField('promoDiscountPct', Number(e.target.value))}
                />
              </div>
              <div style={{ flex: 1, marginBottom: 0 }}>
                <Input
                  label="Vencimiento de Promo"
                  type="date"
                  value={promoExpirationDate}
                  onChange={(e) => setField('promoExpirationDate', e.target.value)}
                />
              </div>
            </div>
          </>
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
