import type { PlanWithActivities, QuotaMap } from './plans.types';
import type { ClassEntity } from './classes.types';

/**
 * Everything the admin dashboard renders in one keyed fetch: stats,
 * financial balance and today's class list.
 */
export interface AdminDashboardResource {
  stats: DashboardStats;
  balance: FinancialBalance;
  todayClasses: ClassEntity[];
}

export interface DashboardStats {
  totalStudents: number;
  activeClasses: number;
}

export interface FinancialBalance {
  monthlyTotal: number;
  annualTotal: number;
  monthlyByPlan: Record<string, number>;
  annualByPlan: Record<string, number>;
}

export interface StudentActivePlan {
  plan_id: string;
  plan_details: string;
  expiration_date: string;
}

export interface StudentNextClass {
  reservation_date: string;
  classes: {
    activity_name: string;
    start_time: string;
    end_time: string;
  } | null;
}

export interface StudentDashboardData {
  activePlan: StudentActivePlan | null;
  nextClass: StudentNextClass | null;
}

export interface StudentClassLimit {
  limit: number;
  classesPerWeek: number;
  perActivity: QuotaMap;
}

/** Raw row shape returned by the get_financial_balance RPC before mapping. */
export interface RpcFinancialBalanceRow {
  monthlyTotal: number | string | null;
  annualTotal: number | string | null;
  monthlyByPlan: Record<string, number | string> | null;
  annualByPlan: Record<string, number | string> | null;
}

/** PostgREST join rows for plan lookups in the student dashboard services. */
export interface StudentProfilePlanNameRow {
  plans: { name: string } | null;
}

export interface StudentProfilePlanRow {
  plan_id: string | null;
  plans: PlanWithActivities | null;
}
