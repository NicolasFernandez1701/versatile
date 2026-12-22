import { supabase } from './supabase';
import { createClient } from '@supabase/supabase-js';
import { useAuthStore } from '../store/useAuthStore';
import type { UserProfile } from '../types/users.types';
import type { Specialty } from '../types/users.types';
import type { StudentOnboardingPayload, TeacherOnboardingPayload } from '../types/users.types';
import type {
  AssignStudentPlanResult,
  CreateUserPayload,
  UpdateMemberProfileFields,
  UpdateMemberPayload
} from '../types/users.types';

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

  /**
   * @deprecated Replaced by `linkSelfAsTeacher` (admin-guarded RPC). Kept as a
   * shim until slice B rewires the callers; will be deleted.
   */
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

  /**
   * Creates a studio invitation through the admin-guarded RPC. The role is
   * resolved server-side when the invited user signs up.
   *
   * @returns the created invitation id (uuid)
   */
  async inviteMember(params: { email: string; role: 'teacher' | 'student' }): Promise<string> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No hay un estudio activo');

    // Defense in depth: the RPC also lower()+trim()s the email server-side.
    const normalizedEmail = params.email.trim().toLowerCase();

    const { data, error } = await supabase.rpc('create_member_invitation', {
      p_email: normalizedEmail,
      p_role: params.role,
      p_studio_id: studioId,
    });

    if (error) throw new Error(error.message || 'No se pudo crear la invitación');
    if (typeof data !== 'string' || data === '') {
      throw new Error('No se pudo crear la invitación');
    }

    return data;
  },

  /**
   * Links the caller (already an admin of the studio) as a teacher of the same
   * studio through the admin-guarded RPC. Re-linking is a no-op server-side.
   */
  async linkSelfAsTeacher(studioId: string): Promise<void> {
    const { error } = await supabase.rpc('link_self_as_teacher', {
      p_studio_id: studioId,
    });

    if (error) throw new Error(error.message || 'No se pudo agregar como profesor');
  },

  /**
   * Marks the caller's own profile onboarding as completed (self-guarded RPC).
   */
  async completeOnboarding(): Promise<void> {
    const { error } = await supabase.rpc('complete_onboarding');

    if (error) throw new Error(error.message || 'No se pudo completar el onboarding');
  },

  /**
   * Saves the caller's own student onboarding details and marks onboarding as
   * completed in one RPC. profile_id and studio_id are derived server-side
   * (auth.uid() / auth_studio_ids()), so no client id is sent.
   */
  async saveStudentOnboardingDetails(details: StudentOnboardingPayload): Promise<void> {
    const { error } = await supabase.rpc('save_student_onboarding_details', {
      p_document_id: details.document_id,
      p_birth_date: details.birth_date,
      p_age: details.age,
      p_address: details.address,
      p_occupation: details.occupation,
      p_emergency_contact_name: details.emergency_contact_name,
      p_emergency_contact_phone: details.emergency_contact_phone,
      p_chronic_diseases: details.chronic_diseases,
      p_allergies: details.allergies,
      p_recent_injuries: details.recent_injuries,
      p_medications: details.medications,
      p_medical_certificate_url: details.medical_certificate_url,
      p_medical_certificate_status: details.medical_certificate_status,
      p_currently_active: details.currently_active,
      p_training_experience: details.training_experience,
      p_daily_work_activity: details.daily_work_activity,
      p_main_objectives: details.main_objectives,
      p_preferred_schedule: details.preferred_schedule,
      p_agreed_to_data_protection: details.agreed_to_data_protection,
      p_agreed_to_medical_exoneration: details.agreed_to_medical_exoneration,
      p_agreed_to_facility_rules: details.agreed_to_facility_rules,
      p_agreed_to_image_rights: details.agreed_to_image_rights,
    });

    if (error) throw new Error(error.message || 'No se pudieron guardar los datos del alumno');
  },

  /**
   * Admin-guarded profile edit through the RPC. Omitted fields are sent as NULL
   * and the RPC leaves the existing value untouched.
   *
   * NOTE: email is deliberately excluded from this whitelist. It also lives in
   * auth.users, so updating profiles.email alone would desync Supabase Auth;
   * admin email edits must go through a deferred auth-level flow.
   */
  async updateMemberProfile(
    profileId: string,
    fields: UpdateMemberProfileFields,
  ): Promise<void> {
    const { error } = await supabase.rpc('update_member_profile', {
      p_profile_id: profileId,
      p_full_name: fields.full_name ?? null,
      p_phone: fields.phone ?? null,
      p_promotion_discount_pct: fields.promotion_discount_pct ?? null,
      p_promotion_expiration_date: fields.promotion_expiration_date ?? null,
    });

    if (error) throw new Error(error.message || 'No se pudo actualizar el perfil del miembro');
  },

  /**
   * @deprecated Replaced by `inviteMember` (create_member_invitation RPC). Kept
   * as a shim until slice B rewires the callers; will be deleted.
   */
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

  async updateUser(id: string, payload: UpdateMemberPayload): Promise<void> {
    // Strip `id` defensively: the primary key is never client-editable (the
    // column-grant whitelist already blocks it server-side).
    const { id: _ignored, ...updatable } = payload as UpdateMemberPayload & { id?: string };
    void _ignored;
    const { error } = await supabase.from('profiles').update(updatable).eq('id', id);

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

  /**
   * @deprecated Replaced by `saveStudentOnboardingDetails`
   * (save_student_onboarding_details RPC). Kept as a shim until slice B rewires
   * the callers; will be deleted.
   */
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
      .select('id, name')
      .order('name', { ascending: true });

    if (error) throw error;
    return (data ?? []) as Specialty[];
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
