import type { ClassEntity, Profile } from '@/core/types/classes.types';

export interface ClassFormProps {
  teachers: Profile[];
  onSuccess?: () => void;
  initialData?: Partial<ClassEntity>;
}
