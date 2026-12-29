import type { RefetchOptions } from '@/core/hooks/shared/useAsyncResource';
import type { ClassEntity, EnrollmentEntity } from '@/core/types/classes.types';

export interface UseAdminCalendarDataResult {
  classes: ClassEntity[];
  loading: boolean;
  refetch: (options?: RefetchOptions) => Promise<void>;
  /** Date-scoped active enrollment counts per class id (agenda counter). */
  dayCounts: Record<string, number>;
  refetchDayCounts: (reservationDate: string) => void | (() => void);
  viewingStudentsClass: ClassEntity | null;
  students: EnrollmentEntity[];
  loadingStudents: boolean;
  openStudentsModal: (cls: ClassEntity, reservationDate: string) => Promise<void>;
  closeStudentsModal: () => void;
}
