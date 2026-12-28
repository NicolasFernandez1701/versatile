import { supabase } from './supabase';
import type { InvitationEntity } from '../types/invitations.types';

export const invitationsService = {
  /**
   * Lists the pending (unconsumed) invitations. RLS policy
   * studio_invitations_admin_select scopes rows to studios where the caller is
   * admin, so no studio filter is needed client-side.
   */
  async getPendingInvitations(): Promise<InvitationEntity[]> {
    const { data, error } = await supabase
      .from('studio_invitations')
      .select('id, email, studio_id, role, created_by, created_at, expires_at, consumed_at')
      .is('consumed_at', null)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data as InvitationEntity[];
  },

  /**
   * Revokes an invitation. RLS policy studio_invitations_admin_delete is
   * admin-scoped and filters silently, so a 0-row delete must fail loud.
   */
  async revokeInvitation(id: string): Promise<void> {
    const { data, error } = await supabase
      .from('studio_invitations')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;

    // RLS blocks are silent; never report success when nothing was deleted.
    if (!data || data.length === 0) {
      throw new Error('No se revocó ninguna invitación (permisos insuficientes o ya no existe)');
    }
  },
};
