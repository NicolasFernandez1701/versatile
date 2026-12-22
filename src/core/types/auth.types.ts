import type { User } from '@supabase/supabase-js';

export type Role = 'admin' | 'teacher' | 'student';

export interface StudioMembership {
  studio_id: string;
  studio_name: string;
  role: Role;
}

/** Raw row shape returned by the studio_members join in fetchMemberships.
 * The untyped supabase builder infers studios as an array even though the
 * many-to-one embed returns an object, so accept both shapes. */
export interface StudioMembershipRow {
  studio_id: string;
  role: Role;
  studios: { name: string } | { name: string }[] | null;
}

export interface AppUser extends User {
  profile?: {
    role: Role;
    has_completed_onboarding: boolean;
    full_name?: string;
    phone?: string;
  };
  membership?: StudioMembership | null;
  memberships?: StudioMembership[] | null;
}

export interface AuthState {
  user: AppUser | null;
  role: Role | null;
  activeRole: Role | null;
  current_studio_id: string | null;
  membership: StudioMembership | null;
  memberships: StudioMembership[];
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: AppUser | null) => void;
  setRole: (role: Role | null) => void;
  setActiveRole: (role: Role) => void;
  setLoading: (isLoading: boolean) => void;
  logout: () => void;
  getCurrentStudioId: () => string | null;
}

// T3 auth pages types

export interface UseRegisterFormOptions {
  initialEmail?: string;
}

export interface UseRegisterFormResult {
  email: string;
  fullName: string;
  password: string;
  confirmPassword: string;
  loading: boolean;
  error: string;
  success: boolean;
  signedIn: boolean;
  alreadyRegistered: boolean;
  setEmail: (value: string) => void;
  setFullName: (value: string) => void;
  setPassword: (value: string) => void;
  setConfirmPassword: (value: string) => void;
  handleSubmit: () => Promise<void>;
}

export interface UseResetPasswordFormResult {
  checkingSession: boolean;
  hasSession: boolean;
  password: string;
  confirmPassword: string;
  loading: boolean;
  error: string;
  success: boolean;
  setPassword: (value: string) => void;
  setConfirmPassword: (value: string) => void;
  handleSubmit: () => Promise<void>;
}

export interface UseForgotPasswordFormResult {
  email: string;
  loading: boolean;
  error: string;
  success: boolean;
  setEmail: (value: string) => void;
  handleSubmit: () => Promise<void>;
}
