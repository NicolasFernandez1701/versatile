import { useState, useCallback } from 'react';
import { financesService } from '@/core/services';
import { useAlert } from '@/ui/useAlert';
import type { UseDropinCollectionResult } from '@/core/types/finances.types';

export function useDropinCollection(): UseDropinCollectionResult {
  const { showSuccess, showError } = useAlert();
  const [chargingId, setChargingId] = useState<string | null>(null);

  const chargeDropin = useCallback(
    async (enrollmentId: string, onSuccess?: () => void) => {
      setChargingId(enrollmentId);
      try {
        await financesService.recordDropinPayment(enrollmentId);
        showSuccess('Pago de clase suelta registrado.');
        onSuccess?.();
      } catch (error: unknown) {
        showError(
          error instanceof Error ? error.message : 'No se pudo registrar el pago de la clase suelta',
        );
      } finally {
        setChargingId(null);
      }
    },
    [showSuccess, showError],
  );

  return { chargingId, chargeDropin };
}
