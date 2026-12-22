export interface UserProfile {
  id: string;
  full_name: string;
  role: 'admin' | 'teacher' | 'student';
  email: string;
  phone?: string;

  // Student Specific
  plan_id?: string;
  plan_expiration_date?: string;
  promotion_discount_pct?: number;
  promotion_expiration_date?: string;
  has_completed_onboarding?: boolean;

  // Joins
  plans?: {
    id: string;
    name: string;
    price: number;
    classes_per_week: number;
  };
  student_details?: StudentDetails;
  classes?: {
    activity_name: string;
    teacher_commission_pct: number;
  }[];

  created_at: string;
}

export interface StudentDetails {
  profile_id: string;

  // Paso 1
  document_id?: string;
  birth_date?: string;
  age?: number;
  address?: string;
  occupation?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;

  // Paso 2
  chronic_diseases?: string;
  allergies?: string;
  recent_injuries?: string;
  medications?: string;
  medical_certificate_url?: string;
  medical_certificate_status?: 'pending' | 'approved' | 'rejected' | 'expired';
  medical_certificate_expiration?: string;

  // Paso 3
  currently_active?: boolean;
  training_experience?: string;
  daily_work_activity?: string;

  // Paso 4
  main_objectives?: string[];
  preferred_schedule?: string;

  // Paso 5
  agreed_to_data_protection?: boolean;
  agreed_to_medical_exoneration?: boolean;
  agreed_to_facility_rules?: boolean;
  agreed_to_image_rights?: boolean;

  created_at?: string;
  updated_at?: string;
}

export interface Specialty {
  id: string;
  name: string;
}

export interface StudentOnboardingPayload {
  document_id: string;
  birth_date: string | null;
  age: number | null;
  address: string;
  occupation: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  chronic_diseases: string;
  allergies: string;
  recent_injuries: string;
  medications: string;
  medical_certificate_url: string | null;
  medical_certificate_status: 'pending' | null;
  currently_active: boolean;
  training_experience: string;
  daily_work_activity: string;
  main_objectives: string[];
  preferred_schedule: string;
  agreed_to_data_protection: boolean;
  agreed_to_medical_exoneration: boolean;
  agreed_to_facility_rules: boolean;
  agreed_to_image_rights: boolean;
}

export interface TeacherOnboardingPayload {
  address: string;
  birth_date: string;
  specialties: string[];
}

export interface CreateUserPayload {
  email: string;
  full_name: string;
  phone?: string;
  role: 'student' | 'teacher';
  password: string;
  studio_id: string;
}

export interface AssignStudentPlanResult {
  planChangeAudited: boolean;
}

/**
 * Whitelisted fields for the update_member_profile RPC. Deliberately excludes
 * email (it also lives in auth.users; editing profiles.email alone desyncs
 * Supabase Auth) and every integrity field (role, plan, studio_id).
 */
export interface UpdateMemberProfileFields {
  full_name?: string;
  phone?: string;
  promotion_discount_pct?: number;
  promotion_expiration_date?: string;
}

/**
 * Fields the admin UI may send when editing a member profile through the
 * legacy direct-update path. `id` is stripped by the service before the
 * update: the primary key is never client-editable.
 */
export type UpdateMemberPayload = Omit<Partial<UserProfile>, 'id'>;

