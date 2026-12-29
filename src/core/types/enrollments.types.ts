export type EnrollmentRefreshFn = () => Promise<void>;

export interface UseEnrollClassParams {
  /** Kept for caller compatibility; self_enroll derives the student from auth.uid(). */
  studentId: string | undefined;
  refresh: EnrollmentRefreshFn;
  /** When false, booking uses the drop-in RPC for priced classes. */
  hasActivePlan?: boolean;
}

export interface EnrollmentEntity {
  id: string;
  student_id: string;
  class_id: string;
  reservation_date: string;
  attendance_status: 'pending' | 'attended' | 'absent' | 'cancelled';
  payment_status?: 'pending' | 'paid' | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  created_at: string;
  plan_id?: string;
  activity_id?: string;

  // Joins
  profiles?: {
    full_name: string;
    email: string;
    phone?: string;
  };
  classes?: {
    activity_name: string;
    day_of_week: number;
    start_time: string;
  };
}
