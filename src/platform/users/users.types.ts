import type { UseDateInputResult } from '@/core/hooks/onboarding/useDateInput';
import type { UsePasswordStepResult } from '@/core/hooks/onboarding/usePasswordStep';
import type { PlanEntity } from '../../core/types/plans.types';
import type { AppUser } from '../auth/auth.types';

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

// T3 security RPC adoption types
export interface UseStudentFormOptions {
  initialData?: UserProfile | null;
  onSuccess?: () => void;
}

export interface UseStudentFormResult {
  fullName: string;
  email: string;
  phone: string;
  promoDiscountPct: number;
  promoExpirationDate: string;
  availablePlans: PlanEntity[];
  plansLoading: boolean;
  planId: string;
  setPlanId: (id: string) => void;
  loading: boolean;
  error: string;
  invitationLink: string | null;
  setField: (field: string, value: string | number) => void;
  reset: () => void;
  dismissInvitation: () => void;
  handleSubmit: () => Promise<void>;
}

export interface UseTeacherFormOptions {
  initialData?: UserProfile | null;
  onSuccess?: () => void;
}

export interface UseTeacherFormResult {
  fullName: string;
  email: string;
  phone: string;
  loading: boolean;
  error: string;
  invitationLink: string | null;
  setField: (field: string, value: string | number) => void;
  reset: () => void;
  dismissInvitation: () => void;
  handleSubmit: () => Promise<void>;
}

export interface UseAdminProfileResult {
  user: AppUser | null;
  isAdmin: boolean;
  fullName: string;
  phone: string;
  saving: boolean;
  error: string;
  setFullName: (value: string) => void;
  setPhone: (value: string) => void;
  save: () => Promise<void>;
  logout: () => Promise<void>;
}

export interface StudentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentId?: string | null; // Si viene null, estamos creando. Si no, editando.
  onSuccess: () => void;
}

export interface TeacherFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: UserProfile | null;
}

export interface UseStudentOnboardingResult {
  step: number;
  totalSteps: number;
  isSubmitting: boolean;
  passwordStep: UsePasswordStepResult;
  dateInput: UseDateInputResult;
  documentId: string;
  setDocumentId: (value: string) => void;
  age: string;
  setAge: (value: string) => void;
  address: string;
  setAddress: (value: string) => void;
  occupation: string;
  setOccupation: (value: string) => void;
  emergencyName: string;
  setEmergencyName: (value: string) => void;
  emergencyPhone: string;
  setEmergencyPhone: (value: string) => void;
  chronicDiseases: string;
  setChronicDiseases: (value: string) => void;
  allergies: string;
  setAllergies: (value: string) => void;
  recentInjuries: string;
  setRecentInjuries: (value: string) => void;
  medications: string;
  setMedications: (value: string) => void;
  hasMedicalCert: 'yes' | 'no';
  setHasMedicalCert: (value: 'yes' | 'no') => void;
  medicalCertFile: File | null;
  setMedicalCertFile: (file: File | null) => void;
  currentlyActive: boolean;
  setCurrentlyActive: (value: boolean) => void;
  trainingExperience: string;
  setTrainingExperience: (value: string) => void;
  dailyActivity: string;
  setDailyActivity: (value: string) => void;
  objectives: string[];
  handleObjectiveToggle: (objective: string) => void;
  objectiveOptions: string[];
  preferredSchedule: string;
  setPreferredSchedule: (value: string) => void;
  agreedData: boolean;
  setAgreedData: (value: boolean) => void;
  agreedMedical: boolean;
  setAgreedMedical: (value: boolean) => void;
  agreedRules: boolean;
  setAgreedRules: (value: boolean) => void;
  agreedImage: boolean;
  setAgreedImage: (value: boolean) => void;
  handleNext: () => Promise<void>;
  handlePrev: () => void;
  handleSubmit: () => Promise<void>;
}

