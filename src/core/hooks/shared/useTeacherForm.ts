import { useState, useCallback } from 'react';
import { usersService } from '@/core/services';
import { useAlert } from '@/ui/useAlert';
import type { UseTeacherFormOptions, UseTeacherFormResult } from '@/core/types/users.types';

export function useTeacherForm({
  initialData,
  onSuccess,
}: UseTeacherFormOptions = {}): UseTeacherFormResult {
  const { showError, showSuccess } = useAlert();

  const [fullName, setFullName] = useState(initialData?.full_name || '');
  const [email, setEmail] = useState(initialData?.email || '');
  const [phone, setPhone] = useState(initialData?.phone || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [invitationLink, setInvitationLink] = useState<string | null>(null);

  const reset = useCallback(() => {
    if (initialData) {
      setFullName(initialData.full_name || '');
      setEmail(initialData.email || '');
      setPhone(initialData.phone || '');
    } else {
      setFullName('');
      setEmail('');
      setPhone('');
    }
    setError('');
    setInvitationLink(null);
  }, [initialData]);

  const dismissInvitation = useCallback(() => {
    setInvitationLink(null);
    onSuccess?.();
  }, [onSuccess]);

  const setField = useCallback((field: string, value: string | number) => {
    const stringValue = String(value);
    switch (field) {
      case 'fullName':
        setFullName(stringValue);
        break;
      case 'email':
        setEmail(stringValue);
        break;
      case 'phone':
        setPhone(stringValue);
        break;
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');
    if (!fullName.trim() || !email.trim()) {
      const message = 'Completa el nombre completo y el correo electrónico.';
      setError(message);
      showError(`Error: ${message}`);
      return;
    }

    setLoading(true);
    try {
      if (!initialData) {
        // Invitation-only signup (migration 010): only the email reaches the
        // RPC. full_name/phone are collected for display and become editable
        // via updateMemberProfile after registration.
        await usersService.inviteMember({ email, role: 'teacher' });
        setInvitationLink(
          `${window.location.origin}/register?email=${encodeURIComponent(email)}`,
        );
        showSuccess('Invitación creada');
        return;
      } else {
        await usersService.updateMemberProfile(initialData.id, {
          full_name: fullName,
          phone: phone.trim() || undefined,
        });
        showSuccess('Profesor actualizado con éxito.');
      }
      onSuccess?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      setError(message);
      showError(`Error: ${message}`);
    } finally {
      setLoading(false);
    }
  }, [initialData, fullName, email, phone, onSuccess, showError, showSuccess]);

  return {
    fullName,
    email,
    phone,
    loading,
    error,
    invitationLink,
    setField,
    reset,
    dismissInvitation,
    handleSubmit,
  };
}
