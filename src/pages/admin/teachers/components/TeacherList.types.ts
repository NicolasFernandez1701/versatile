import type { UserProfile } from '@/core/types/users.types';

export interface TeacherListProps {
  teachers: UserProfile[];
  loading: boolean;
  onDelete: (id: string) => void;
  onEdit: (teacher: UserProfile) => void;
  onManageRoles: (teacher: UserProfile) => void;
}
