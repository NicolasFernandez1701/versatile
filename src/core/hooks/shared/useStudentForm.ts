import { useState, useCallback, useMemo } from 'react';
import { usersService, plansService } from '@/core/services';
import { useAsyncResource } from './useAsyncResource';
import { useAlert } from '@/ui/useAlert';
import type { UseStudentFormOptions, UseStudentFormResult } from '@/core/types/users.types';
import type { PlanEntity } from '@/core/types/plans.types';

export function useStudentForm({
  initialData,
  onSuccess,
}: UseStudentFormOptions = {}): UseStudentFormResult {
  const { showAlert, showError, showSuccess } = useAlert();

  const [fullName, setFullName] = useState(initialData?.full_name || '');
  const [email, setEmail] = useState(initialData?.email || '');
  const [phone, setPhone] = useState(initialData?.phone || '');
  const [promoDiscountPct, setPromoDiscountPct] = useState(initialData?.promotion_discount_pct || 0);
  const [promoExpirationDate, setPromoExpirationDate] = useState(
    initialData?.promotion_expiration_date || '',
  );
  const [planId, setPlanId] = useState(initialData?.plan_id ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [invitationLink, setInvitationLink] = useState<string | null>(null);

  // Only an existing student can change plans from this form; a brand-new
  // student has no plan to pick here, so the fetch stays disabled on create.
  const plansResource = useAsyncResource<PlanEntity[]>(
    async () => plansService.getActivePlans(),
    [],
    {
      enabled: !!initialData,
      onError: (error) => {
        console.error(error);
      },
    },
  );

  const availablePlans = useMemo(() => plansResource.data ?? [], [plansResource.data]);

  const reset = useCallback(() => {
    if (initialData) {
      setFullName(initialData.full_name || '');
      setEmail(initialData.email || '');
      setPhone(initialData.phone || '');
      setPromoDiscountPct(initialData.promotion_discount_pct || 0);
      setPromoExpirationDate(initialData.promotion_expiration_date || '');
      setPlanId(initialData.plan_id ?? '');
    } else {
      setFullName('');
      setEmail('');
      setPhone('');
      setPromoDiscountPct(0);
      setPromoExpirationDate('');
      setPlanId('');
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
      case 'promoDiscountPct':
        setPromoDiscountPct(Number(value));
        break;
      case 'promoExpirationDate':
        setPromoExpirationDate(stringValue);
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
        // RPC. full_name/phone are collected for the admin's reference and
        // become editable via updateMemberProfile after registration.
        await usersService.inviteMember({ email, role: 'student' });
        setInvitationLink(
          `${window.location.origin}/register?email=${encodeURIComponent(email)}`,
        );
        showSuccess('Invitación creada');
        return;
      } else {
        await usersService.updateMemberProfile(initialData.id, {
          full_name: fullName,
          phone: phone.trim() || undefined,
          promotion_discount_pct: promoDiscountPct,
          promotion_expiration_date: promoExpirationDate || undefined,
        });

        const planChanged = planId !== '' && planId !== (initialData.plan_id ?? '');
        if (planChanged) {
          const { planChangeAudited } = await usersService.assignStudentPlan(
            initialData.id,
            planId,
          );
          if (planChangeAudited) {
            showSuccess(
              'Plan asignado. No se registró ningún pago: acordate de cobrarlo desde Finanzas.',
            );
          } else {
            showAlert(
              'Advertencia',
              'El plan se asignó, pero no se pudo guardar el registro de auditoría del cambio de plan. Avisá a soporte para conciliarlo.',
            );
          }
        } else {
          showSuccess('Alumno actualizado con éxito.');
        }
      }
      onSuccess?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      setError(message);
      showError(`Error: ${message}`);
    } finally {
      setLoading(false);
    }
  }, [
    initialData,
    fullName,
    email,
    phone,
    promoDiscountPct,
    promoExpirationDate,
    planId,
    onSuccess,
    showAlert,
    showError,
    showSuccess,
  ]);

  return {
    fullName,
    email,
    phone,
    promoDiscountPct,
    promoExpirationDate,
    availablePlans,
    plansLoading: plansResource.loading,
    planId,
    setPlanId,
    loading,
    error,
    invitationLink,
    setField,
    reset,
    dismissInvitation,
    handleSubmit,
  };
}
