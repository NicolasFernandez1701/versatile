import type { Specialty } from '@/core/types/users.types';
import type { ClassEntity } from '@/core/types/classes.types';

export interface UseClassFormOptions {
  initialData?: Partial<ClassEntity>;
  onSuccess?: () => void;
}

export interface UseClassFormResult {
  activityName: string;
  selectedDays: number[];
  startTime: string;
  endTime: string;
  teacher: string;
  maxCapacity: number;
  basePrice: number;
  teacherCommission: number;
  specialties: Specialty[];
  loading: boolean;
  error: string;
  setField: (field: string, value: string | number | number[]) => void;
  reset: () => void;
  handleSubmit: () => Promise<void>;
}
