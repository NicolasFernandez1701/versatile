import { useCallback, useState } from 'react';
import { classesService } from '@/core/services';
import { useAsyncResource } from '@/core/hooks/shared/useAsyncResource';
import type { ClassEntity, EnrollmentEntity } from '@/core/types/classes.types';
import type { UseAdminCalendarDataResult } from './useAdminCalendarData.types';

/**
 * Calendar-page data access: the classes list and the enrolled-students modal.
 * Extracted from AdminCalendarPage so the page stops importing the services
 * layer. Runtime contract mirrors the previous page behavior, with one
 * accepted delta (AD-2): a missing studio id reports `loading: false` instead
 * of the previous permanently-stuck loader, and never calls the service.
 */
export function useAdminCalendarData(studioId: string | undefined): UseAdminCalendarDataResult {
  const resource = useAsyncResource<ClassEntity[]>(
    async () => {
      if (!studioId) {
        throw new Error('useAdminCalendarData requires a studio id');
      }
      const [classesData, counts] = await Promise.all([
        classesService.getClasses(studioId),
        classesService.getClassActiveCounts(studioId),
      ]);
      const countByClass = new Map(counts.map((c) => [c.class_id, c.active_count]));
      return classesData.map((cls) => ({
        ...cls,
        enrollments: [{ count: countByClass.get(cls.id) ?? 0 }],
      }));
    },
    [studioId],
    {
      enabled: !!studioId,
      // The page had no toast here: it logged the raw error and nothing else.
      onError: (error) => {
        console.error(error);
      },
    },
  );

  const [viewingStudentsClass, setViewingStudentsClass] = useState<ClassEntity | null>(null);
  const [students, setStudents] = useState<EnrollmentEntity[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Lists ALL active enrollments of the class (every reservation date), so the
  // modal matches the agenda's "Anotados" counter and never shows an empty
  // list just because the selected calendar day has no reservations yet.
  const openStudentsModal = useCallback(async (cls: ClassEntity) => {
    setViewingStudentsClass(cls);
    setLoadingStudents(true);
    try {
      const data = await classesService.getEnrolledStudents(cls.id);
      setStudents(data);
    } catch (error) {
      console.error('Error fetching students:', error);
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  // Matches the page: closing clears only the viewed class, keeping `students`
  // until the next open replaces them.
  const closeStudentsModal = useCallback(() => {
    setViewingStudentsClass(null);
  }, []);

  return {
    classes: resource.data ?? [],
    loading: resource.loading,
    refetch: resource.refetch,
    viewingStudentsClass,
    students,
    loadingStudents,
    openStudentsModal,
    closeStudentsModal,
  };
}

export type { UseAdminCalendarDataResult } from './useAdminCalendarData.types';
