import type { RefetchOptions } from '@/core/hooks/shared/useAsyncResource';
import type { ClassEntity, EnrollmentEntity } from '@/core/types/classes.types';

export interface UseAdminCalendarDataResult {
  classes: ClassEntity[];
  loading: boolean;
  refetch: (options?: RefetchOptions) => Promise<void>;
  viewingStudentsClass: ClassEntity | null;
  students: EnrollmentEntity[];
  loadingStudents: boolean;
  openStudentsModal: (cls: ClassEntity, reservationDate: string) => Promise<void>;
  closeStudentsModal: () => void;
}
