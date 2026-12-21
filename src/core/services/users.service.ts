import { supabase } from './supabase';
import { createClient } from '@supabase/supabase-js';
import { useAuthStore } from '../store/useAuthStore';
import type { UserProfile } from '../types/users.types';
import type { Specialty } from '../types/users.types';
import type { StudentOnboardingPayload, TeacherOnboardingPayload } from '../types/users.types';
import type { CreateUserPayload, AssignStudentPlanResult } from '../types/users.types';

// Cliente secundario para no pisar la sesión del administrador al crear usuarios
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const authClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

export const usersService = {
  async getStudents(studioId: string): Promise<UserProfile[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, plans(*), studio_members!inner(*)')
      .eq('studio_members.studio_id', studioId)
      .eq('studio_members.role', 'student')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data as UserProfile[];
  },

  async getTeachers(studioId: string): Promise<UserProfile[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, classes(activity_name, teacher_commission_pct), studio_members!inner(*)')
      .eq('studio_members.studio_id', studioId)
      .eq('studio_members.role', 'teacher')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data as UserProfile[];
  },

  async addSelfAsTeacher(studioId: string): Promise<void> {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;
    if (!session?.user) throw new Error('No hay sesión activa');

    const userId = session.user.id;

    const { data: existing } = await supabase
      .from('studio_members')
      .select('*')
      .eq('studio_id', studioId)
      .eq('user_id', userId)
      .eq('role', 'teacher')
      .maybeSingle();

    if (existing) throw new Error('Ya sos profesor de este estudio');

    const { error } = await supabase.from('studio_members').insert([
      { studio_id: studioId, user_id: userId, role: 'teacher' },
    ]);

    if (error) throw error;

    // Mark onboarding as completed — the admin profile already exists,
    // no need to go through teacher onboarding when switching roles.
    await supabase
      .from('profiles')
      .update({ has_completed_onboarding: true })
      .eq('id', userId);
  },

  async createUser(payload: CreateUserPayload): Promise<void> {
    // 1. Crear en Auth (esto dispara el trigger handle_new_user en la DB)
    const { data, error } = await authClient.auth.signUp({
      email: payload.email,
      password: payload.password,
      options: {
        data: {
          full_name: payload.full_name,
          phone: payload.phone,
          role: payload.role,
          studio_id: payload.studio_id
        }
      }
    });

    if (error) throw error;
    if (!data.user) throw new Error('No se pudo crear el usuario');
  },

  async updateUser(id: string, payload: Partial<UserProfile>): Promise<void> {
    const { error } = await supabase.from('profiles').update(payload).eq('id', id);

    if (error) throw error;
  },

  async assignStudentPlan(
    studentId: string,
    planId: string,
  ): Promise<AssignStudentPlanResult> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No active studio');

    // The RPC performs the assignment and the plan_changes audit row in ONE
    // transaction with the month-end expiration convention computed server-side,
    // so a failure rolls everything back: there is no "assignment without
    // audit" intermediate state anymore.
    const { data, error } = await supabase.rpc('assign_student_plan', {
      p_studio_id: studioId,
      p_student_id: studentId,
      p_new_plan_id: planId,
    });

    if (error) throw error;

    return { planChangeAudited: Boolean(data?.plan_change_id) };
  },

  async updatePassword(newPassword: string): Promise<void> {
    const { error: authError } = await supabase.auth.updateUser({ password: newPassword });
    if (authError) throw authError;
  },

  async saveOnboardingDetails(profileId: string, details: StudentOnboardingPayload): Promise<void> {
    const studioId = useAuthStore.getState().current_studio_id;

    // 1. Insert Student Details
    const { error: detailsError } = await supabase
      .from('student_details')
      .insert([{ profile_id: profileId, studio_id: studioId, ...details }]);

    if (detailsError) throw detailsError;

    // 2. Mark Onboarding as Completed in Profiles
    const { error: profileError } = await supabase
      .from('profiles')
      .update({ has_completed_onboarding: true })
      .eq('id', profileId);

    if (profileError) throw profileError;
  },

  async saveTeacherOnboardingDetails(details: TeacherOnboardingPayload): Promise<void> {
    // The studio is derived server-side from auth_studio_ids() instead of read from
    // the auth store: current_studio_id can be empty right after signup or a token
    // refresh, which sent studio_id as null and failed the insert with 23502.
    // The RPC also upserts, so retrying after a partial failure is safe.
    const { error } = await supabase.rpc('save_teacher_onboarding_details', {
      p_address: details.address,
      p_birth_date: details.birth_date,
      p_specialties: details.specialties,
    });

    if (error) throw new Error(error.message || 'No se pudieron guardar los datos del profesor');
  },

  async getSpecialties(): Promise<Specialty[]> {
    const { data, error } = await supabase
      .from('specialties')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    return data;
  },

  async deleteUser(id: string): Promise<void> {
    // Unlinking never deletes the profile. The RPC removes the studio membership and
    // unassigns the classes taught in that studio in one transaction. Access is
    // revoked because every rule derives from studio_members (auth_studio_ids),
    // while the profile, the historical classes and the commissions are preserved.
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No hay un estudio activo');

    const { error } = await supabase.rpc('unlink_studio_member', {
      p_studio_id: studioId,
      p_user_id: id,
    });

    // The RPC raises on every rejected case (not an admin, not a member, last admin),
    // so a silent no-op is impossible. Surface the real database message.
    if (error) throw new Error(error.message || 'No se pudo desvincular al profesor');
  }
};
