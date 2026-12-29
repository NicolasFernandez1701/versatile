import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FinancesPage } from './FinancesPage';
import type { PaymentEntity } from '@/core/types/finances.types';

const mockUseFinancesData = vi.hoisted(() => vi.fn());
const mockUsePaymentHistory = vi.hoisted(() => vi.fn());

vi.mock('@/core/hooks/admin/useFinancesData', () => ({
  useFinancesData: mockUseFinancesData,
}));

vi.mock('@/core/hooks/admin/usePaymentHistory', () => ({
  usePaymentHistory: mockUsePaymentHistory,
}));

vi.mock('./components/RecordPaymentModal', () => ({
  RecordPaymentModal: () => null,
}));

vi.mock('./components/DropinSaleModal', () => ({
  DropinSaleModal: () => null,
}));

const PAYMENT: PaymentEntity = {
  id: 'pay-1',
  student_id: 'stu-1',
  amount: 8000,
  payment_date: '2026-07-10',
  expiration_date: '2026-08-10',
  plan_details: 'Plan Mensual',
  payment_method: 'efectivo',
  original_amount: 10000,
  discount_applied: 0,
  surcharge_applied: 0,
  late_payment: false,
  late_fee_applied: false,
  is_first_payment: false,
  created_at: '2026-07-10T00:00:00Z',
  profiles: { id: 'stu-1', full_name: 'María García' },
};

describe('FinancesPage — historial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseFinancesData.mockReturnValue({
      payments: [PAYMENT],
      balance: { monthlyTotal: 8000, annualTotal: 8000, monthlyByPlan: {}, annualByPlan: {} },
      loading: false,
      fetchPayments: vi.fn(),
      fetchBalance: vi.fn(),
    });
    mockUsePaymentHistory.mockReturnValue({
      searchTerm: '',
      setSearchTerm: vi.fn(),
      methodFilter: 'all',
      setMethodFilter: vi.fn(),
      currentPage: 1,
      setCurrentPage: vi.fn(),
      paginatedPayments: [PAYMENT],
      filteredPayments: [PAYMENT],
      totalPages: 1,
    });
  });

  it('muestra los montos original y cobrado explícitos con la marca de ajuste manual', () => {
    render(<FinancesPage />);

    fireEvent.click(screen.getByText('Historial de Pagos'));

    expect(screen.getByText(/Original \$10\.000 → Cobrado \$8\.000/)).toBeInTheDocument();
    expect(screen.getByText('ajuste manual')).toBeInTheDocument();
    expect(screen.queryByText('Editado manualmente')).not.toBeInTheDocument();
  });
});
