export interface Profile {
  id: string;
  full_name: string;
  email?: string;
  phone?: string;
  role?: string;
}

export interface ClassEntity {
  id: string;
  activity_name: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  capacity: number;
  base_price: number;
  teacher_commission_pct: number;
  is_active: boolean;
  // Campos cruzados (Joins)
  profiles?: { full_name: string };
  enrollments?: { count: number }[];
}

/**
 * One weekly schedule slot of an activity, ready for insertion as a
 * `classes` row. The data model is unchanged: 1 row = 1 slot.
 */
export interface ClassSlotInsert {
  day_of_week: number;
  start_time: string;
  end_time: string;
  teacher_id: string;
  capacity: number;
  base_price: number;
  teacher_commission_pct: number;
}

export interface ClassActiveCount {
  class_id: string;
  active_count: number;
}

export interface ClassActiveCountRow {
  class_id: string;
  active_count: number | string | null;
}

export interface EnrollmentEntity {
  id: string;
  class_id: string;
  student_id: string;
  reservation_date: string;
  attendance_status: 'pending' | 'attended' | 'absent' | 'cancelled';
  payment_status?: 'pending' | 'paid' | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  profiles?: Profile;
}
