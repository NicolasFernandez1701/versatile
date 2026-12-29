import type { ClassEntity } from './classes.types';
import type { EnrollmentEntity } from './enrollments.types';

/**
 * Attendance values allowed by the enrollments.attendance_status CHECK
 * constraint and by the mark_attendance RPC. Note that 'confirmed' is NOT a
 * valid DB value (the legacy TS union was wrong).
 */
export type AttendanceStatus = 'pending' | 'attended' | 'absent' | 'cancelled';

/** Per-record optimistic status overrides kept before the RPC refresh. */
export type AttendanceStatusOverrideMap = Record<string, 'present' | 'absent'>;

export type PaymentStatus = 'pending' | 'paid' | null;

export interface EnrollmentRow {
  id: string;
  student_id: string;
  class_id: string;
  reservation_date: string;
  attendance_status: AttendanceStatus;
  payment_status?: PaymentStatus;
  cancelled_at?: string | null;
  profiles?: {
    id: string;
    full_name: string;
    email: string;
    phone: string;
  }[];
}

export interface AttendanceRecord {
  id: string; // Will map to enrollment id
  enrollment_id: string; // Will also map to enrollment id for backwards compatibility
  date: string;
  status: 'present' | 'absent' | 'confirmed' | 'cancelled' | 'pending';
  payment_status?: PaymentStatus;
  enrollments?: {
    student_id: string;
    class_id: string;
    profiles?: {
      id: string;
      full_name: string;
      email: string;
      phone: string;
    };
  };
}

export interface UseClassAttendanceParams {
  selectedClass: ClassEntity | null;
  activeTab: 'asistencia' | 'padron';
  todayStr: string;
}

export interface UseClassAttendanceResult {
  enrollments: EnrollmentEntity[];
  attendances: AttendanceRecord[];
  loadingDetails: boolean;
  handleToggleAttendance: (record: AttendanceRecord, newStatus: 'present' | 'absent') => Promise<void>;
}
