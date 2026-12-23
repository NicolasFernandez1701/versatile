/**
 * Minimal structural shape of a form input change event, so platform
 * contracts stay framework-agnostic (F3 gate) while remaining assignable
 * to React's ChangeEvent<HTMLInputElement> in the UI layer.
 */
export interface InputChangeEvent {
  target: { value: string };
}

export interface UseDateInputResult {
  value: string;
  setValue: (value: string) => void;
  age: string;
  handleChange: (e: InputChangeEvent) => void;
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
