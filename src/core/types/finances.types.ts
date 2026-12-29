import type { FormEvent } from 'react';
import type { ClassEntity, Profile } from './classes.types';

export interface PaymentEntity {
  id: string;
  student_id: string;
  amount: number;
  payment_date: string;
  expiration_date: string;
  plan_details: string;
  payment_method: 'efectivo' | 'transferencia';
  original_amount: number;
  discount_applied: number;
  surcharge_applied: number;
  late_payment: boolean;
  late_fee_applied: boolean;
  is_first_payment: boolean;
  created_at: string;

  // Joins
  profiles?: Profile;
}

export interface PlanChangePayload {
  newPlanId: string;
  studentId: string;
}

export interface RecordPaymentPayload {
  student_id: string;
  plan_id?: string;
  amount: number;
  expiration_date: string;
  plan_details: string;
  payment_method: 'efectivo' | 'transferencia';
  original_amount: number;
  discount_applied: number;
  surcharge_applied: number;
  late_payment: boolean;
  late_fee_applied: boolean;
  is_first_payment: boolean;
  planChange?: PlanChangePayload;
}

export type DropinPaymentMethod = 'efectivo' | 'transferencia';

export interface UseDropinSaleParams {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export interface UseDropinSaleResult {
  students: StudentWithPlan[];
  classesList: ClassEntity[];
  selectedStudentId: string;
  selectStudent: (studentId: string) => void;
  selectedClassId: string;
  selectClass: (classId: string) => void;
  reservationDate: string;
  setReservationDate: (value: string) => void;
  amount: string;
  setAmount: (value: string) => void;
  paymentMethod: DropinPaymentMethod;
  setPaymentMethod: (value: DropinPaymentMethod) => void;
  isSubmitting: boolean;
  handleSubmit: (e: FormEvent) => Promise<void>;
}

export interface DropinSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export interface UseDropinCollectionResult {
  chargingId: string | null;
  chargeDropin: (enrollmentId: string, onSuccess?: () => void) => Promise<void>;
}

export interface StudentWithPlan {
  id: string;
  full_name: string;
  email: string;
  plan_id: string | null;
  promotion_expiration_date: string | null;
  promotion_discount_pct: number | null;
  plans: {
    id: string;
    name: string;
    price: number;
    classes_per_week: number;
  } | null;
}
