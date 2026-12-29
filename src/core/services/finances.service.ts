import { supabase } from './supabase';
import { useAuthStore } from '../store/useAuthStore';
import type {
  DropinPaymentMethod,
  PaymentEntity,
  RecordPaymentPayload,
  StudentWithPlan,
} from '../types/finances.types';

export const financesService = {
  async getPayments(studioId: string): Promise<PaymentEntity[]> {
    const { data, error } = await supabase
      .from('payments')
      .select('*, profiles(full_name, email)')
      .eq('studio_id', studioId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data as PaymentEntity[];
  },

  async getStudentsWithPlans(studioId: string): Promise<StudentWithPlan[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, plans(*)')
      .eq('role', 'student')
      .eq('studio_id', studioId);

    if (error) throw error;
    return data as StudentWithPlan[];
  },

  async hasExistingPayments(studentId: string): Promise<boolean> {
    const { count, error } = await supabase
      .from('payments')
      .select('*', { count: 'exact', head: true })
      .eq('student_id', studentId);

    if (error) throw error;
    return (count ?? 0) > 0;
  },

  /** Admin sells a drop-in class: creates reservation + payment atomically. */
  async sellDropin(
    studentId: string,
    classId: string,
    reservationDate: string,
    amount?: number,
    method?: DropinPaymentMethod,
  ): Promise<void> {
    const { error } = await supabase.rpc('sell_dropin', {
      p_student_id: studentId,
      p_class_id: classId,
      p_reservation_date: reservationDate,
      p_amount: amount ?? null,
      p_method: method ?? 'efectivo',
    });

    if (error) throw new Error(error.message || 'No se pudo registrar la clase suelta');
  },

  /** Admin collects a pending drop-in reservation and marks it paid. */
  async recordDropinPayment(
    enrollmentId: string,
    amount?: number,
    method?: DropinPaymentMethod,
  ): Promise<void> {
    const { error } = await supabase.rpc('record_dropin_payment', {
      p_enrollment_id: enrollmentId,
      p_amount: amount ?? null,
      p_method: method ?? 'efectivo',
    });

    if (error) throw new Error(error.message || 'No se pudo registrar el pago de la clase suelta');
  },

  async recordPayment(payload: RecordPaymentPayload): Promise<{ planChangeAudited: boolean }> {
    const studioId = useAuthStore.getState().current_studio_id;
    if (!studioId) throw new Error('No active studio');

    // The RPC performs payment insert, profile update and the plan_changes audit
    // row in ONE transaction: a failure rolls everything back, so there is no
    // "assignment without audit" intermediate state anymore.
    const { data, error } = await supabase.rpc('record_payment', {
      p_studio_id: studioId,
      p_student_id: payload.student_id,
      p_plan_id: payload.plan_id ?? null,
      p_amount: payload.amount,
      // p_payment_date is omitted: the RPC defaults to CURRENT_DATE, matching
      // the previous client insert that also relied on the column default.
      p_expiration_date: payload.expiration_date,
      p_plan_details: payload.plan_details,
      p_payment_method: payload.payment_method,
      p_original_amount: payload.original_amount,
      p_discount_applied: payload.discount_applied,
      p_surcharge_applied: payload.surcharge_applied,
      p_late_payment: payload.late_payment,
      p_late_fee_applied: payload.late_fee_applied,
      p_is_first_payment: payload.is_first_payment,
      p_new_plan_id: payload.planChange?.newPlanId ?? null,
    });

    if (error) throw error;

    // With the atomic RPC the audit either happened inside the same transaction
    // or the whole flow rolled back (and the error above surfaced instead).
    const planChangeAudited = !payload.planChange || Boolean(data?.plan_change_id);
    return { planChangeAudited };
  }
};
