import type { EnrollmentEntity } from '@/core/types/classes.types';

export interface EnrolledStudentsModalProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  students: EnrollmentEntity[];
  isLoading: boolean;
  onStudentRemoved?: () => void;
  /** Unenrollment is an admin-only action (RLS enrolls admin-only); renderers
   * must pass false for any non-admin viewer of the shared grid. */
  canRemove?: boolean;
}
