import { useState, useCallback, useEffect } from 'react';
import { authService } from '@/core/services';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { UseResetPasswordFormResult } from '@/core/types/auth.types';

const PASSWORD_RULES_MESSAGE =
  'La contraseña debe tener al menos 8 caracteres, una letra y un número.';

function isValidPassword(password: string): boolean {
  return password.length >= 8 && /[a-zA-Z]/.test(password) && /\d/.test(password);
}

export function useResetPasswordForm(): UseResetPasswordFormResult {
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPasswordState] = useState('');
  const [confirmPassword, setConfirmPasswordState] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;

    authService
      .getCurrentUser()
      .then((user) => {
        if (active) setHasSession(Boolean(user));
      })
      .catch(() => {
        if (active) setHasSession(false);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const setPassword = useCallback((value: string) => {
    setPasswordState(value);
    setError('');
    setSuccess(false);
  }, []);

  const setConfirmPassword = useCallback((value: string) => {
    setConfirmPasswordState(value);
    setError('');
    setSuccess(false);
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');

    if (!password || !confirmPassword) {
      setError('Por favor completa todos los campos.');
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
      await authService.updatePassword(password);
      setSuccess(true);
    } catch (err: unknown) {
      const message = getErrorMessage(
        err,
        'No pudimos actualizar la contraseña. Intentá nuevamente.',
      );
      setError(message);
      setSuccess(false);
    } finally {
      setLoading(false);
    }
  }, [password, confirmPassword]);

  return {
    checkingSession,
    hasSession,
    password,
    confirmPassword,
    loading,
    error,
    success,
    setPassword,
    setConfirmPassword,
    handleSubmit,
  };
}
