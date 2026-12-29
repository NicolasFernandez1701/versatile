import type { useDateInput } from './useDateInput';
import type { usePasswordStep } from './usePasswordStep';
import type { Specialty } from '@/core/types/users.types';

/** The specialties list has a visible state machine: the previous behavior
 * rendered an infinite "Cargando especialidades..." for empty AND failed
 * fetches (the error was only console-logged), which dead-ended the
 * onboarding on a freshly reset database with no seeded specialties. */
export type SpecialtiesState = 'loading' | 'ready' | 'empty' | 'error';

export interface UseTeacherOnboardingResult {
  step: number;
  totalSteps: number;
  isSubmitting: boolean;
  passwordStep: ReturnType<typeof usePasswordStep>;
  address: string;
  setAddress: (value: string) => void;
  dateInput: ReturnType<typeof useDateInput>;
  specialtiesList: Specialty[];
  specialtiesState: SpecialtiesState;
  retrySpecialties: () => Promise<void>;
  selectedSpecialties: string[];
  toggleSpecialty: (id: string) => void;
  handleNext: () => Promise<void>;
  handlePrev: () => void;
  handleSubmit: () => Promise<void>;
}
