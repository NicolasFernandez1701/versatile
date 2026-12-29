import type { Role } from '@/core/types/auth.types';
import type { ManageableRole } from '@/core/types/users.types';

export type MemberRolePendingActionType = 'add' | 'remove';

export interface MemberRolePendingAction {
  type: MemberRolePendingActionType;
  role: ManageableRole;
}

export interface UseMemberRolesParams {
  studioId: string | null;
  userId: string | null;
  isOpen: boolean;
}

export interface UseMemberRolesResult {
  roles: Role[];
  loadingRoles: boolean;
  pendingAction: MemberRolePendingAction | null;
  error: string | null;
  addRole: (role: ManageableRole) => Promise<void>;
  removeRole: (role: ManageableRole) => Promise<void>;
  reloadRoles: () => Promise<void>;
}
