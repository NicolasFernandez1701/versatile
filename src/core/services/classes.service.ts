import { supabase } from './supabase';
import { useAuthStore } from '../store/useAuthStore';
import type {
  ClassActiveCount,
  ClassActiveCountRow,
  ClassEntity,
  ClassSlotInsert,
  EnrollmentEntity,
  Profile,
} from '../types/classes.types';

/**
 * Ensures the class activity exists in the studio specialty catalog.
 * The result used to be ignored: a failed upsert left the class created while the
 * activity never appeared in the specialty list, with no signal to anyone.
 */
async function upsertActivitySpecialty(activityName: string, studioId: string): Promise<void> {
  const { error } = await supabase
    .from('specialties')
    .upsert({ name: activityName, studio_id: studioId }, { onConflict: 'name,studio_id' });

  if (error) throw error;
}


export const classesService = {
  async getClasses(studioId: string): Promise<ClassEntity[]> {
    const { data, error } = await supabase
      .from('classes')
      .select('*, profiles(full_name)')
      .eq('studio_id', studioId)
      .order('day_of_week', { ascending: true });

    if (error) throw error;
    return data as ClassEntity[];
  },

  /**
   * Per-class active (non-cancelled) enrollment counts. The legacy
   * enrollments(count) embed counted cancelled rows too, so consumers use this
   * admin/teacher-guarded RPC instead.
   */
  async getClassActiveCounts(studioId: string): Promise<ClassActiveCount[]> {
    const { data, error } = await supabase.rpc('get_class_active_counts', {
      p_studio_id: studioId,
    });

    if (error) throw error;
    return ((data ?? []) as ClassActiveCountRow[]).map((row) => ({
      class_id: row.class_id,
      active_count: Number(row.active_count ?? 0),
    }));
  },

  /**
   * Active (non-cancelled) enrollment counts per class FOR ONE DATE only.
   * The agenda is date-scoped: its "Anotados" counter must answer "how many
   * are coming to this class today/that day", not the class-wide total.
   */
  async getActiveEnrollmentCountsForDate(
    studioId: string,
    reservationDate: string
  ): Promise<Record<string, number>> {
    const { data, error } = await supabase
      .from('enrollments')
      .select('class_id')
      .eq('studio_id', studioId)
      .eq('reservation_date', reservationDate)
      .neq('attendance_status', 'cancelled');

    if (error) throw error;
    const counts: Record<string, number> = {};
    for (const row of (data ?? []) as { class_id: string }[]) {
      counts[row.class_id] = (counts[row.class_id] ?? 0) + 1;
    }
    return counts;
  },

    async getClassesByTeacher(teacherId: string): Promise<ClassEntity[]> {
    const { data, error } = await supabase
      .from('classes')
      .select('*, profiles(full_name)')
      .eq('teacher_id', teacherId)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });

    if (error) throw error;
    return data as ClassEntity[];
  },

  async deactivateClass(id: string): Promise<void> {
    // Classes are deactivated, never deleted: enrollments.class_id and
    // commissions.class_id both cascade on delete, so removing a class would
    // destroy the attendance history and the teacher commission records with it.
    const { data, error } = await supabase
      .from('classes')
      .update({ is_active: false })
      .eq('id', id)
      .select('id');

    if (error) throw error;

    // RLS blocks are silent; never report success when nothing was updated.
    if (!data || data.length === 0) {
      throw new Error('No se desactivó ninguna clase (permisos insuficientes o la clase ya no existe)');
    }
  },

  async getEnrolledStudents(
    classId: string,
    reservationDate?: string
  ): Promise<EnrollmentEntity[]> {
    let query = supabase
      .from('enrollments')
      .select('id, reservation_date, attendance_status, payment_status, cancelled_at, profiles(id, full_name, email, phone)')
      .eq('class_id', classId);

    if (reservationDate) {
      query = query.eq('reservation_date', reservationDate);
    }

    query = query.neq('attendance_status', 'cancelled');

    const { data, error } = await query;

    if (error) throw error;
    return data as unknown as EnrollmentEntity[];
  },

  async cancelEnrollment(enrollmentId: string): Promise<void> {
    const userId = useAuthStore.getState().user?.id ?? null;
    const { data, error } = await supabase
      .from('enrollments')
      .update({
        attendance_status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_by: userId,
      })
      .eq('id', enrollmentId)
      .neq('attendance_status', 'cancelled')
      .select('id');

    if (error) throw error;

    // RLS blocks are silent; never report success when nothing was updated.
    if (!data || data.length === 0) {
      throw new Error('No se canceló ninguna inscripción (permisos insuficientes o ya no existe)');
    }
  },

  async getTeachers(): Promise<Profile[]> {
    const { data, error } = await supabase.from('profiles').select('*').eq('role', 'teacher');

    if (error) throw error;
    return data as Profile[];
  },

  async createClass(payload: Partial<ClassEntity>): Promise<void> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No active studio');

    if (payload.activity_name) {
      await upsertActivitySpecialty(payload.activity_name, studioId);
    }

    const { error } = await supabase.from('classes').insert({ ...payload, studio_id: studioId });
    if (error) throw error;
  },

  /**
   * All ACTIVE rows of one activity (grouped by activity_name) for the
   * current studio. Powers the activity-level editor: renaming or editing
   * an activity shows and updates every weekly slot at once.
   */
  async getClassesByActivity(activityName: string): Promise<ClassEntity[]> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No active studio');

    const { data, error } = await supabase
      .from('classes')
      .select('*, profiles(full_name)')
      .eq('studio_id', studioId)
      .eq('activity_name', activityName)
      .eq('is_active', true)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });

    if (error) throw error;
    return data as ClassEntity[];
  },

  /**
   * Bulk creation of weekly slots for one activity: upserts the specialty
   * catalog once and inserts one `classes` row per slot in a single batch.
   * Each slot carries its own teacher, commission, times (and, via shared
   * form fields, capacity/price applied to every row).
   */
  async createSlots(activityName: string, slots: ClassSlotInsert[]): Promise<void> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No active studio');

    if (slots.length === 0) return;

    if (activityName) {
      await upsertActivitySpecialty(activityName, studioId);
    }

    const records = slots.map((slot) => ({
      ...slot,
      activity_name: activityName,
      studio_id: studioId,
    }));

    const { error } = await supabase.from('classes').insert(records);
    if (error) throw error;
  },

  async getClassById(id: string): Promise<ClassEntity> {
    const { data, error } = await supabase.from('classes').select('*').eq('id', id).single();

    if (error) throw error;
    return data as ClassEntity;
  },

  async updateClass(id: string, payload: Partial<ClassEntity>): Promise<void> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No active studio');

    if (payload.activity_name) {
      await upsertActivitySpecialty(payload.activity_name, studioId);
    }

    const { error } = await supabase.from('classes').update(payload).eq('id', id);

    if (error) throw error;
  }
};
