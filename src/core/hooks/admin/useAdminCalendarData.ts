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
      return classesService.getClasses(studioId);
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

  // The agenda "Anotados" counter is DATE-SCOPED, like the modal: it answers
  // how many students are coming to each class on the selected day. The page
  // owns the selected day; this hook owns every service call.
  const [dayCounts, setDayCounts] = useState<Record<string, number>>({});

  const refetchDayCounts = useCallback(
    (reservationDate: string) => {
      if (!studioId) return;
      let cancelled = false;
      classesService
        .getActiveEnrollmentCountsForDate(studioId, reservationDate)
        .then((counts) => {
          if (!cancelled) setDayCounts(counts);
        })
        .catch((error) => console.error('Error fetching day counts:', error));
      return () => {
        cancelled = true;
      };
    },
    [studioId],
  );

  // The modal is DATE-SCOPED on purpose: it answers "who is coming to this
  // class on the selected day". The page passes the selected reservation date;
  // the agenda counter is date-scoped too, so counter and modal always agree.
  const openStudentsModal = useCallback(
    async (cls: ClassEntity, reservationDate: string) => {
      setViewingStudentsClass(cls);
      setLoadingStudents(true);
      try {
        const data = await classesService.getEnrolledStudents(cls.id, reservationDate);
        setStudents(data);
      } catch (error) {
        console.error('Error fetching students:', error);
      } finally {
        setLoadingStudents(false);
      }
    },
    [],
  );

  // Matches the page: closing clears only the viewed class, keeping `students`
  // until the next open replaces them.
  const closeStudentsModal = useCallback(() => {
    setViewingStudentsClass(null);
  }, []);

  return {
    classes: resource.data ?? [],
    loading: resource.loading,
    refetch: resource.refetch,
    dayCounts,
    refetchDayCounts,
    viewingStudentsClass,
    students,
    loadingStudents,
    openStudentsModal,
    closeStudentsModal,
  };
}

export type { UseAdminCalendarDataResult } from './useAdminCalendarData.types';
