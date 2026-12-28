import { useCallback, useState } from 'react';
import { invitationsService } from '@/core/services';
import { useAsyncResource } from '@/core/hooks/shared/useAsyncResource';
import type { InvitationEntity, UseInvitationsResult } from '@/core/types/invitations.types';

/**
 * Pending studio invitations for the admin page. Fetching is handled by
 * useAsyncResource (auto-fetch on mount + refetch); toasts are owned by the
 * page so the hook only surfaces errors and busy state.
 */
export function useInvitations(): UseInvitationsResult {
  const [isRevoking, setIsRevoking] = useState(false);

  const resource = useAsyncResource<InvitationEntity[]>(
    async () => invitationsService.getPendingInvitations(),
    [],
  );

  // refetch is a stable useCallback([]) identity; depending on the whole
  // resource object would recreate this callback every render.
  const refetchInvitations = resource.refetch;

  const revokeInvitation = useCallback(
    async (id: string) => {
      setIsRevoking(true);
      try {
        await invitationsService.revokeInvitation(id);
        await refetchInvitations();
      } finally {
        setIsRevoking(false);
      }
    },
    [refetchInvitations],
  );

  return {
    invitations: resource.data ?? [],
    loading: resource.loading,
    error: resource.error,
    revokeInvitation,
    isRevoking,
  };
}
