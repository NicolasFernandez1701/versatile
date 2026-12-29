import type { Specialty } from '@/core/types/users.types';
import type { ClassEntity, ClassSlotInsert } from '@/core/types/classes.types';

/**
 * One editable weekly slot in the class form. `id` is present only when the
 * slot maps to an existing `classes` row (edit mode): slots without it are
 * new rows to insert, and initial rows missing from the final list are
 * deactivated on save (never hard-deleted: enrollment and commission
 * history cascade on delete).
 */
export interface ClassSlotDraft {
  key: string;
  id?: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  teacher_id: string;
  teacher_commission_pct: number;
}

export interface UseClassFormOptions {
  initialData?: Partial<ClassEntity>;
  onSuccess?: () => void;
}

export interface UseClassFormResult {
  activityName: string;
  slots: ClassSlotDraft[];
  /** Shared across slots: written to every row on save (bulk edit). */
  maxCapacity: number;
  /** Shared across slots: written to every row on save (bulk edit). */
  basePrice: number;
  specialties: Specialty[];
  loading: boolean;
  /** True while the activity's existing rows are being fetched in edit mode. */
  slotsLoading: boolean;
  error: string;
  setActivityName: (value: string) => void;
  setMaxCapacity: (value: number) => void;
  setBasePrice: (value: number) => void;
  updateSlot: (key: string, patch: Partial<Omit<ClassSlotDraft, 'key' | 'id'>>) => void;
  addSlot: () => void;
  duplicateSlot: (key: string) => void;
  removeSlot: (key: string) => void;
  reset: () => void;
  handleSubmit: () => Promise<void>;
}

export type { ClassSlotInsert };
