import { useState, useCallback } from 'react';
import { authService } from '@/core/services';
import { isValidEmail } from '@/core/utils/validation';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type {
  UseRegisterFormOptions,
  UseRegisterFormResult,
} from '@/core/types/auth.types';

const PASSWORD_RULES_MESSAGE =
  'La contraseña debe tener al menos 8 caracteres, una letra y un número.';
const ALREADY_REGISTERED_PATTERN = /already (?:been )?registered|ya (?:está|fue) registrad/i;

function isValidPassword(password: string): boolean {
  return password.length >= 8 && /[a-zA-Z]/.test(password) && /\d/.test(password);
}

export function useRegisterForm({
  initialEmail = '',
}: UseRegisterFormOptions = {}): UseRegisterFormResult {
  const [email, setEmailState] = useState(initialEmail);
  const [fullName, setFullNameState] = useState('');
  const [password, setPasswordState] = useState('');
  const [confirmPassword, setConfirmPasswordState] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  const clearFeedback = useCallback(() => {
    setError('');
    setAlreadyRegistered(false);
  }, []);

  const setEmail = useCallback(
    (value: string) => {
      setEmailState(value);
      clearFeedback();
    },
    [clearFeedback],
  );

  const setFullName = useCallback(
    (value: string) => {
      setFullNameState(value);
      clearFeedback();
    },
    [clearFeedback],
  );

  const setPassword = useCallback(
    (value: string) => {
      setPasswordState(value);
      clearFeedback();
    },
    [clearFeedback],
  );

  const setConfirmPassword = useCallback(
    (value: string) => {
      setConfirmPasswordState(value);
      clearFeedback();
    },
    [clearFeedback],
  );

  const handleSubmit = useCallback(async () => {
    setError('');
    setAlreadyRegistered(false);

    if (!email.trim() || !fullName.trim() || !password || !confirmPassword) {
      setError('Por favor completa todos los campos.');
      return;
    }

    if (!isValidEmail(email)) {
      setError('Ingresá un email válido.');
      return;
    }

    if (!isValidPassword(password)) {
      setError(PASSWORD_RULES_MESSAGE);
      return;
    }

    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const data = await authService.register({
        email: email.trim(),
        password,
        full_name: fullName.trim(),
      });

      if (data?.session) {
        setSignedIn(true);
      } else {
        setSuccess(true);
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'No pudimos crear tu cuenta. Intentá nuevamente.');
      setError(message);
      setAlreadyRegistered(ALREADY_REGISTERED_PATTERN.test(message));
    } finally {
      setLoading(false);
    }
  }, [email, fullName, password, confirmPassword]);

  return {
    email,
    fullName,
    password,
    confirmPassword,
    loading,
    error,
    success,
    signedIn,
    alreadyRegistered,
    setEmail,
    setFullName,
    setPassword,
    setConfirmPassword,
    handleSubmit,
  };
}
