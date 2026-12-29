import type { ClassEntity } from '@/core/types/classes.types';

export interface UseTeacherDashboardResult {
  classes: ClassEntity[];
  loading: boolean;
}
