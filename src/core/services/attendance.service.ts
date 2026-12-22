import { supabase } from './supabase';
import type { EnrollmentEntity } from '../types/enrollments.types';
import type {
  AttendanceRecord,
  AttendanceStatus,
  EnrollmentRow
} from '../types/attendance.types';

export type { AttendanceRecord, AttendanceStatus } from '../types/attendance.types';

function mapAttendanceStatus(
  raw: 'pending' | 'attended' | 'absent' | 'cancelled'
): AttendanceRecord['status'] {
  if (raw === 'attended') return 'present';
  return raw;
}

export const attendanceService = {
  /**
   * Obtiene la lista de todos los inscriptos a una clase, sin importar la fecha.
   */
  async getClassEnrollments(classId: string): Promise<EnrollmentEntity[]> {
    const { data, error } = await supabase
      .from('enrollments')
      .select(
        `
        id,
        student_id,
        class_id,
        reservation_date,
        attendance_status,
        profiles (
          id,
          full_name,
          phone,
          email
        )
      `
      )
      .eq('class_id', classId);

    if (error) throw error;

    return ((data || []) as unknown as EnrollmentRow[]).map((enr) => ({
      id: enr.id,
      student_id: enr.student_id,
      class_id: enr.class_id,
      reservation_date: enr.reservation_date,
      attendance_status: enr.attendance_status,
      created_at: '',
      profiles: enr.profiles?.[0]
        ? {
            full_name: enr.profiles[0].full_name,
            email: enr.profiles[0].email,
            phone: enr.profiles[0].phone
          }
        : undefined
    }));
  },

  /**
   * Obtiene la asistencia de una clase en una fecha específica.
   */
  async getClassAttendanceByDate(classId: string, date: string): Promise<AttendanceRecord[]> {
    const { data, error } = await supabase
      .from('enrollments')
      .select(
        `
        id,
        student_id,
        class_id,
        reservation_date,
        attendance_status,
        profiles (
          id,
          full_name,
          phone,
          email
        )
      `
      )
      .eq('class_id', classId)
      .eq('reservation_date', date)
      .neq('attendance_status', 'cancelled'); // No mostramos a los que cancelaron

    if (error) throw error;

    // Mapear al formato esperado por el frontend
    return ((data || []) as unknown as EnrollmentRow[]).map((enr: EnrollmentRow) => ({
      id: enr.id,
      enrollment_id: enr.id,
      date: enr.reservation_date,
      status: mapAttendanceStatus(enr.attendance_status),
      enrollments: {
        student_id: enr.student_id,
        class_id: enr.class_id,
        profiles: enr.profiles?.[0]
      }
    }));
  },

  /**
   * Sets the attendance status of an enrollment through the mark_attendance RPC
   * (allowed for the class teacher or a studio admin).
   */
  async setAttendanceStatus(enrollmentId: string, status: AttendanceStatus): Promise<void> {
    const { error } = await supabase.rpc('mark_attendance', {
      p_enrollment_id: enrollmentId,
      p_attendance_status: status,
    });

    if (error) throw new Error(error.message || 'No se pudo marcar la asistencia');
  },

  /**
   * Marca la asistencia de un alumno (crea o actualiza el registro).
   *
   * @deprecated Replaced by `setAttendanceStatus` (mark_attendance RPC). Maps
   * the legacy 'present' value to 'attended' and delegates. The legacy
   * 'confirmed' value is no longer accepted: it was never a valid DB value.
   * Kept as a shim until slice B rewires the hook; will be deleted.
   */
  async markAttendance(
    enrollmentId: string,
    _date: string,
    status: 'present' | 'absent' | 'pending'
  ): Promise<void> {
    const mappedStatus: AttendanceStatus = status === 'present' ? 'attended' : status;
    await this.setAttendanceStatus(enrollmentId, mappedStatus);
  },

  /**
   * Obtiene las asistencias de un alumno a partir de sus enrollments.
   */
  async getStudentAttendances(studentId: string): Promise<AttendanceRecord[]> {
    const { data, error } = await supabase
      .from('enrollments')
      .select(
        `
        id,
        student_id,
        class_id,
        reservation_date,
        attendance_status
      `
      )
      .eq('student_id', studentId);

    if (error) throw error;

    return ((data || []) as unknown as EnrollmentRow[]).map((enr: EnrollmentRow) => ({
      id: enr.id,
      enrollment_id: enr.id,
      date: enr.reservation_date,
      status: mapAttendanceStatus(enr.attendance_status),
      enrollments: {
        student_id: enr.student_id,
        class_id: enr.class_id
      }
    }));
  },

  /**
   * Permite al alumno confirmar o cancelar su asistencia (booking).
   */
  async toggleStudentBooking(
    enrollmentId: string,
    _date: string,
    newStatus: 'confirmed' | 'cancelled'
  ): Promise<void> {
    const mappedStatus = newStatus === 'confirmed' ? 'pending' : 'cancelled';
    const { error } = await supabase
      .from('enrollments')
      .update({ attendance_status: mappedStatus })
      .eq('id', enrollmentId);

    if (error) throw error;
  }
};
