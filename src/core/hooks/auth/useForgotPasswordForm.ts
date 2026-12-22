import { useState, useCallback } from 'react';
import { authService } from '@/core/services';
import { isValidEmail } from '@/core/utils/validation';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { UseForgotPasswordFormResult } from '@/core/types/auth.types';

export function useForgotPasswordForm(): UseForgotPasswordFormResult {
  const [email, setEmailState] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const setEmail = useCallback((value: string) => {
    setEmailState(value);
    setError('');
    setSuccess(false);
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');
    setSuccess(false);

    if (!email.trim()) {
      setError('Por favor completa todos los campos.');
      return;
    }

    if (!isValidEmail(email)) {
      setError('Ingresá un email válido.');
      return;
    }

    setLoading(true);
    try {
      await authService.resetPasswordForEmail(
        email.trim(),
        `${window.location.origin}/reset-password`,
      );
      setSuccess(true);
    } catch (err: unknown) {
      const message = getErrorMessage(
        err,
        'No pudimos enviar el email. Intentá nuevamente.',
      );
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [email]);

  return {
    email,
    loading,
    error,
    success,
    setEmail,
    handleSubmit,
  };
}
