import type { ChangeEvent } from 'react';

export interface UseDateInputResult {
  value: string;
  setValue: (value: string) => void;
  age: string;
  handleChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

export interface UsePasswordStepResult {
  newPassword: string;
  setNewPassword: (value: string) => void;
  confirmPassword: string;
  setConfirmPassword: (value: string) => void;
  showNewPassword: boolean;
  toggleShowNewPassword: () => void;
  showConfirmPassword: boolean;
  toggleShowConfirmPassword: () => void;
  isSubmitting: boolean;
  validate: () => string | null;
  submitPassword: () => Promise<boolean>;
}
