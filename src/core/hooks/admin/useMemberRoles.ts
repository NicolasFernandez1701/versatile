import { useCallback, useState } from 'react';
import { usersService } from '@/core/services';
import { useUsersStore } from '@/core/store/useUsersStore';
import { useAsyncResource } from '@/core/hooks/shared/useAsyncResource';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { Role } from '@/core/types/auth.types';
import type { ManageableRole } from '@/core/types/users.types';
import type {
  MemberRolePendingAction,
  UseMemberRolesParams,
  UseMemberRolesResult,
} from './useMemberRoles.types';

export function useMemberRoles({
  studioId,
  userId,
  isOpen,
}: UseMemberRolesParams): UseMemberRolesResult {
  const [pendingAction, setPendingAction] = useState<MemberRolePendingAction | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const resource = useAsyncResource<Role[]>(
    async () => {
      if (!studioId || !userId) return [];
      return usersService.getMemberRoles(studioId, userId);
    },
    [studioId, userId],
    { enabled: isOpen && !!studioId && !!userId },
  );

  const reloadRoles = resource.refetch;

  // A member can legitimately hold both teacher and student roles, so refresh
  // both lists after any change instead of trying to hide dual-role members.
  const refreshMemberLists = useCallback(async () => {
    const usersStore = useUsersStore.getState();
    await Promise.all([usersStore.fetchStudents(), usersStore.fetchTeachers()]);
  }, []);

  const addRole = useCallback(
    async (role: ManageableRole) => {
      if (!studioId || !userId || pendingAction) return;
      setPendingAction({ type: 'add', role });
      setMutationError(null);
      try {
        await usersService.addMemberRole(studioId, userId, role);
        await reloadRoles();
        await refreshMemberLists();
      } catch (err: unknown) {
        setMutationError(getErrorMessage(err, 'No se pudo agregar el rol'));
        throw err;
      } finally {
        setPendingAction(null);
      }
    },
    [studioId, userId, pendingAction, reloadRoles, refreshMemberLists],
  );

  const removeRole = useCallback(
    async (role: ManageableRole) => {
      if (!studioId || !userId || pendingAction) return;
      setPendingAction({ type: 'remove', role });
      setMutationError(null);
      try {
        await usersService.removeMemberRole(studioId, userId, role);
        await reloadRoles();
        await refreshMemberLists();
      } catch (err: unknown) {
        setMutationError(getErrorMessage(err, 'No se pudo quitar el rol'));
        throw err;
      } finally {
        setPendingAction(null);
      }
    },
    [studioId, userId, pendingAction, reloadRoles, refreshMemberLists],
  );

  return {
    roles: resource.data ?? [],
    loadingRoles: resource.loading,
    pendingAction,
    error: mutationError ?? (resource.error ? resource.error.message : null),
    addRole,
    removeRole,
    reloadRoles,
  };
}
