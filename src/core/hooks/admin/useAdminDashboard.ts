import { dashboardService } from '@/core/services';
import { useAsyncResource } from '@/core/hooks/shared/useAsyncResource';
import type { AdminDashboardResource } from '@/core/types/dashboard.types';
import { useAuthStore } from '@/core/store/useAuthStore';

/**
 * Aggregates the admin dashboard resource: stats, financial balance and
 * today's classes, fetched together for the current studio through the
 * shared keyed primitive (newest-wins + unmount safety).
 */
export function useAdminDashboard() {
  const { current_studio_id } = useAuthStore();

  const resource = useAsyncResource<AdminDashboardResource>(
    async () => {
      if (!current_studio_id) {
        throw new Error('AdminDashboard requires a studio');
      }
      const [stats, balance, todayClasses] = await Promise.all([
        dashboardService.getDashboardStats(current_studio_id),
        dashboardService.getFinancialBalance(current_studio_id),
        dashboardService.getTodayClasses(),
      ]);
      return { stats, balance, todayClasses };
    },
    [current_studio_id],
    {
      enabled: !!current_studio_id,
      onError: (error) => {
        console.error('Error cargando el dashboard:', error);
      },
    },
  );

  return resource;
}
