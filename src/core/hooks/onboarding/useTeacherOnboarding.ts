import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/core/store/useAuthStore';
import { usersService } from '@/core/services';
import { useAlert } from '@/ui/useAlert';
import { usePasswordStep } from './usePasswordStep';
import { useDateInput } from './useDateInput';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { Specialty, TeacherOnboardingPayload } from '@/core/types/users.types';
import type {
  SpecialtiesState,
  UseTeacherOnboardingResult,
} from './useTeacherOnboarding.types';

export function useTeacherOnboarding(): UseTeacherOnboardingResult {
  const { user } = useAuthStore();
  const { showError } = useAlert();

  const [step, setStep] = useState(1);
  const totalSteps = 3;
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordStep = usePasswordStep();
  const dateInput = useDateInput();

  const [address, setAddress] = useState('');
  const [specialtiesList, setSpecialtiesList] = useState<Specialty[]>([]);
  const [specialtiesState, setSpecialtiesState] = useState<SpecialtiesState>('loading');
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>([]);

  // Promise-chained, not async/await + direct call: the initial state is
  // already 'loading', setState only happens in async callbacks (the
  // set-state-in-effect rule forbids sync setState in the effect body), and a
  // retry keeps the previous state visible until the new result settles.
  const loadSpecialties = useCallback(() => {
    return usersService
      .getSpecialties()
      .then((data) => {
        setSpecialtiesList(data);
        // A freshly reset database has no specialties: they are created by
        // the admin when building classes. That must surface as an empty
        // state, not as an eternal spinner.
        setSpecialtiesState(data.length > 0 ? 'ready' : 'empty');
      })
      .catch((err) => {
        console.error('Error fetching specialties:', err);
        setSpecialtiesState('error');
      });
  }, []);

  useEffect(() => {
    loadSpecialties();
  }, [loadSpecialties]);

  const toggleSpecialty = useCallback((id: string) => {
    setSelectedSpecialties((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  }, []);

  const handleNext = useCallback(async () => {
    if (step === 1) {
      const passwordError = passwordStep.validate();
      if (passwordError) {
        showError(passwordError);
        return;
      }
      setIsSubmitting(true);
      let success: boolean;
      try {
        success = await passwordStep.submitPassword();
      } finally {
        // If submitPassword throws, the button must not stay disabled forever.
        setIsSubmitting(false);
      }
      if (!success) return;
    }
    if (step === 2) {
      if (!address.trim()) {
        showError('Completá tu dirección');
        return;
      }
      if (dateInput.value.length !== 10) {
        showError('La fecha de nacimiento debe tener el formato DD/MM/YYYY');
        return;
      }
    }
    setStep((s) => Math.min(s + 1, totalSteps));
  }, [step, passwordStep, address, dateInput.value, showError]);

  const handlePrev = useCallback(() => {
    setStep((s) => Math.max(s - 1, 1));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (selectedSpecialties.length === 0) {
      showError('Debés seleccionar al menos una especialidad');
      return;
    }
    if (!user) {
      showError('No hay sesión activa');
      return;
    }

    try {
      setIsSubmitting(true);
      const [dd, mm, yyyy] = dateInput.value.split('/');
      const isoDate = `${yyyy}-${mm}-${dd}`;

      const payload: TeacherOnboardingPayload = {
        address,
        birth_date: isoDate,
        specialties: selectedSpecialties,
      };

      await usersService.saveTeacherOnboardingDetails(payload);
      window.location.href = '/teacher/dashboard';
    } catch (error: unknown) {
      showError(getErrorMessage(error, 'Error guardando datos'));
      setIsSubmitting(false);
    }
  }, [selectedSpecialties, user, dateInput.value, address, showError]);

  return {
    step,
    totalSteps,
    isSubmitting,
    specialtiesState,
    retrySpecialties: loadSpecialties,
    passwordStep,
    address,
    setAddress,
    dateInput,
    specialtiesList,
    selectedSpecialties,
    toggleSpecialty,
    handleNext,
    handlePrev,
    handleSubmit,
  };
}
