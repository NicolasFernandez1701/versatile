import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService, usersService } from '@/core/services';
import { useAuthStore } from '@/core/store/useAuthStore';
import { useAlert } from '@/ui/useAlert';
import type { UseAdminProfileResult } from '@/core/types/users.types';

export function useAdminProfile(): UseAdminProfileResult {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const clearSession = useAuthStore((state) => state.logout);
  const { showSuccess, showError } = useAlert();
  const navigate = useNavigate();

  const userId = user?.id;
  const isAdmin = user?.profile?.role === 'admin';

  const [fullName, setFullName] = useState(user?.profile?.full_name || '');
  const [phone, setPhone] = useState(user?.profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = useCallback(async () => {
    if (!userId) return;
    if (!fullName.trim()) {
      setError('El nombre completo es obligatorio.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      // Admin profile edits go through the admin-guarded RPC; email is excluded
      // on purpose because it also lives in auth.users.
      await usersService.updateMemberProfile(userId, {
        full_name: fullName.trim(),
        phone: phone.trim() || undefined,
      });
      const refreshedUser = await authService.getCurrentUser();
      if (refreshedUser) {
        setUser(refreshedUser);
      }
      showSuccess('Perfil actualizado con éxito.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al actualizar el perfil';
      setError(message);
      showError(message);
    } finally {
      setSaving(false);
    }
  }, [userId, fullName, phone, setUser, showSuccess, showError]);

  const logout = useCallback(async () => {
    await authService.logout();
    clearSession();
    navigate('/login');
  }, [clearSession, navigate]);

  return {
    user,
    isAdmin,
    fullName,
    phone,
    saving,
    error,
    setFullName,
    setPhone,
    save,
    logout,
  };
}
