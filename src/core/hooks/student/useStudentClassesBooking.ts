import { useCallback } from 'react';
import { enrollmentsService } from '@/core/services';
import { useAlert } from '@/ui/useAlert';
import type { StudentClassLimit } from '@/core/types/dashboard.types';
import type {
  EnrollmentRefreshFn,
  UseEnrollClassParams,
} from '@/core/types/enrollments.types';

export const CANCEL_CUTOFF_MINUTES = 30;
export const CANCEL_CUTOFF_HINT = 'Cancelación cerrada (menos de 30 min)';

/** Class wall time in the device's local timezone (studio's region for this product). */
export function buildClassDateTime(reservationDate: string, startTime: string): Date {
  const [year, month, day] = reservationDate.split('-').map(Number);
  const [hours, minutes] = startTime.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

/** A student can self-cancel only while more than 30 minutes remain before start. */
export function isCancelWindowOpen(classDateTime: Date, now: Date = new Date()): boolean {
  const cutoffMs = CANCEL_CUTOFF_MINUTES * 60 * 1000;
  return classDateTime.getTime() > now.getTime() + cutoffMs;
}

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

export function useEnrollClass({ refresh, hasActivePlan = true }: UseEnrollClassParams) {
  const { showSuccess, showError } = useAlert();

  const enroll = useCallback(
    async (classId: string, classDate: Date, basePrice?: number) => {
      // Kept for caller compatibility; both RPCs derive the date server-side.
      void classDate;
      const isDropin = hasActivePlan === false && (basePrice ?? 0) > 0;
      try {
        if (isDropin) {
          await enrollmentsService.selfEnrollDropin(classId);
          showSuccess('Reserva registrada. Pendiente de pago.');
        } else {
          // Migration 010: student self-booking goes through self_enroll RPC
          // (direct INSERT is denied by RLS; studio, student and date are derived
          // server-side).
          await enrollmentsService.selfEnroll(classId);
          showSuccess('¡Lugar reservado con éxito!');
        }
        await refresh();
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Error desconocido';
        showError(message);
      }
    },
    [refresh, hasActivePlan, showSuccess, showError],
  );

  return { enroll };
}

export function useCancelClass({ refresh }: { refresh: EnrollmentRefreshFn }) {
  const { showSuccess, showError } = useAlert();

  const cancel = useCallback(
    async (reservationId: string) => {
      try {
        await enrollmentsService.selfCancelEnrollment(reservationId);
        showSuccess('Tu reserva fue cancelada. Te esperamos otra vez.');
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
