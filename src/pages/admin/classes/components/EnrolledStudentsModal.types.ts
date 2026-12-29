import type { EnrollmentEntity } from '@/core/types/classes.types';

export interface EnrolledStudentsModalProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  students: EnrollmentEntity[];
  isLoading: boolean;
  onStudentRemoved?: () => void;
  /** Called after a pending drop-in reservation is collected. */
  onPaymentRecorded?: () => void;
  /** Unenrollment is an admin-only action (RLS enrolls admin-only). Defaults
   * to false so a non-admin viewer without the flag never sees the destructive
   * button; admin callers must pass true explicitly. */
  canRemove?: boolean;
}
