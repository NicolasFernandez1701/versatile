import type { ClassEntity, EnrollmentEntity, Profile } from '@/core/types/classes.types';

export interface UseClassesManagementResult {
  classes: ClassEntity[];
  teachers: Profile[];
  loading: boolean;
  viewingStudentsClass: ClassEntity | null;
  students: EnrollmentEntity[];
  loadingStudents: boolean;
  fetchClasses: () => Promise<void>;
  createClass: (payload: Partial<ClassEntity>) => Promise<void>;
  updateClass: (id: string, payload: Partial<ClassEntity>) => Promise<void>;
  deactivateClass: (id: string) => Promise<void>;
  toggleStatus: (id: string, currentStatus: boolean) => Promise<void>;
  openStudentsModal: (cls: ClassEntity) => Promise<void>;
  closeStudentsModal: () => void;
}

export interface ClassesResource {
  classes: ClassEntity[];
  teachers: Profile[];
}
