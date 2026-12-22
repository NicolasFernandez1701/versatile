import { useCallback } from 'react';
import { enrollmentsService } from '@/core/services';
import { useAlert } from '@/ui/useAlert';
import type { StudentClassLimit } from '@/core/types/dashboard.types';
import type {
  EnrollmentRefreshFn,
  UseEnrollClassParams,
} from '@/core/types/enrollments.types';

export function isActivityAvailable(
  activityName: string,
  planLimits: StudentClassLimit,
): boolean {
  const quota = planLimits.perActivity[activityName];
  const totalConsumed = Object.values(planLimits.perActivity).reduce(
    (sum, q) => sum + q.consumed,
    0,
  );

  if (quota && quota.remaining <= 0) return false;
  if (totalConsumed >= planLimits.limit && planLimits.limit > 0) return false;
  return true;
}

export function useEnrollClass({ refresh }: UseEnrollClassParams) {
  const { showSuccess, showError } = useAlert();

  const enroll = useCallback(
    async (classId: string, classDate: Date) => {
      // Kept for caller compatibility; self_enroll derives the date server-side.
      void classDate;
      try {
        // Migration 010: student self-booking must go through self_enroll RPC
        // (direct INSERT is denied by RLS; studio, student and date are derived
        // server-side).
        await enrollmentsService.selfEnroll(classId);
        showSuccess('¡Lugar reservado con éxito!');
        await refresh();
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Error desconocido';
        showError(message);
      }
    },
    [refresh, showSuccess, showError],
  );

  return { enroll };
}

export function useCancelClass({ refresh }: { refresh: EnrollmentRefreshFn }) {
  const { showSuccess, showError } = useAlert();

  const cancel = useCallback(
    async (reservationId: string) => {
      try {
        await enrollmentsService.unenrollStudent(reservationId);
        showSuccess('Reserva cancelada. Cupo liberado.');
        await refresh();
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Error desconocido';
        showError(message);
      }
    },
    [refresh, showSuccess, showError],
  );

  return { cancel };
}
