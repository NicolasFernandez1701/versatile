import { useEffect, useState } from 'react';
import { useAuthStore } from '@/core/store/useAuthStore';
import { classesService } from '@/core/services';
import type { ClassEntity } from '@/core/types/classes.types';
import type { UseTeacherDashboardResult } from './useTeacherDashboard.types';

/**
 * Teacher dashboard data: the teacher's classes with their ACTIVE enrollment
 * counts (cancelled rows excluded, via get_class_active_counts) merged into
 * the ClassEntity shape the dashboard cards already consume.
 */
export function useTeacherDashboard(): UseTeacherDashboardResult {
  const { user, current_studio_id } = useAuthStore();
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) return;

    let cancelled = false;
    Promise.all([
      classesService.getClassesByTeacher(user.id),
      current_studio_id
        ? classesService.getClassActiveCounts(current_studio_id)
        : Promise.resolve([]),
    ])
      .then(([classesData, counts]) => {
        if (cancelled) return;
        const countByClass = new Map(counts.map((c) => [c.class_id, c.active_count]));
        setClasses(
          classesData.map((cls) => ({
            ...cls,
            enrollments: [{ count: countByClass.get(cls.id) ?? 0 }],
          })),
        );
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, current_studio_id]);

  return { classes, loading };
}
