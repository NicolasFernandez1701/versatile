/** Role a studio invitation can grant (admins are never self-assigned). */
export type InvitationRole = 'teacher' | 'student';

/**
 * Mirrors public.studio_invitations. An invitation is pending while
 * `consumed_at` is NULL; `expires_at` is informational (the consume path is
 * server-side and the DB does not reject expired rows on read).
 */
export interface InvitationEntity {
  id: string;
  email: string;
  studio_id: string;
  role: InvitationRole;
  created_by: string | null;
  created_at: string;
  expires_at: string;
  consumed_at: string | null;
}

/** Public surface of the admin invitations hook. Fetching is automatic
 * (useAsyncResource); revocation refetches internally, so no manual refetch
 * is exposed. */
export interface UseInvitationsResult {
  invitations: InvitationEntity[];
  loading: boolean;
  error: Error | null;
  revokeInvitation: (id: string) => Promise<void>;
  isRevoking: boolean;
}
