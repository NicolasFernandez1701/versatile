import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DropinSaleModal } from './DropinSaleModal';
import type { StudentWithPlan } from '@/core/types/finances.types';
import type { ClassEntity } from '@/core/types/classes.types';

const mockGetStudentsWithPlans = vi.hoisted(() => vi.fn());
const mockGetClasses = vi.hoisted(() => vi.fn());
const mockSellDropin = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());
const mockOnClose = vi.hoisted(() => vi.fn());
const mockOnSuccess = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  financesService: {
    getStudentsWithPlans: mockGetStudentsWithPlans,
    sellDropin: mockSellDropin,
  },
  classesService: {
    getClasses: mockGetClasses,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showError: mockShowError, showSuccess: mockShowSuccess }),
}));

vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: Object.assign(() => ({ current_studio_id: 'studio-1' }), {
    getState: () => ({ current_studio_id: 'studio-1' }),
  }),
}));

const STUDENTS: StudentWithPlan[] = [
  {
    id: 'stu-1',
    full_name: 'María García',
    email: 'maria@test.com',
    plan_id: null,
    plans: null,
    promotion_expiration_date: null,
    promotion_discount_pct: null,
  },
];

const CLASSES: ClassEntity[] = [
  {
    id: 'cls-1',
    activity_name: 'Boxeo',
    teacher_id: 'tea-1',
    day_of_week: 3,
    start_time: '19:00:00',
    end_time: '20:00:00',
    capacity: 15,
    base_price: 5000,
    teacher_commission_pct: 50,
    is_active: true,
  },
];

describe('DropinSaleModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 7, 15, 12, 0, 0));
    mockGetStudentsWithPlans.mockResolvedValue(STUDENTS);
    mockGetClasses.mockResolvedValue(CLASSES);
    mockSellDropin.mockResolvedValue('enr-dropin');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderModal = () =>
    render(
      <DropinSaleModal
        isOpen={true}
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />,
    );

  it('registra una clase suelta con el precio precargado de la clase', async () => {
    renderModal();

    await waitFor(() => expect(screen.getByLabelText('Alumno')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Alumno'), { target: { value: 'stu-1' } });
    fireEvent.change(screen.getByLabelText('Clase'), { target: { value: 'cls-1' } });

    expect(screen.getByLabelText('Precio de la clase suelta ($)')).toHaveValue(5000);

    fireEvent.change(screen.getByLabelText('Precio de la clase suelta ($)'), {
      target: { value: '6000' },
    });
    fireEvent.change(screen.getByLabelText('Método de pago'), {
      target: { value: 'transferencia' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar clase suelta' }));

    await waitFor(() => {
      expect(mockSellDropin).toHaveBeenCalledWith(
        'stu-1',
        'cls-1',
        '2026-08-15',
        6000,
        'transferencia',
      );
    });
    expect(mockShowSuccess).toHaveBeenCalledWith('Clase suelta registrada.');
    expect(mockOnSuccess).toHaveBeenCalled();
    expect(mockOnClose).toHaveBeenCalled();
  });

  it('muestra el mensaje real del error cuando el alta falla', async () => {
    mockSellDropin.mockRejectedValueOnce(
      new Error('La clase ha alcanzado su capacidad máxima para esa fecha.'),
    );
    renderModal();

    await waitFor(() => expect(screen.getByLabelText('Alumno')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Alumno'), { target: { value: 'stu-1' } });
    fireEvent.change(screen.getByLabelText('Clase'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar clase suelta' }));

    await waitFor(() => {
      expect(mockShowError).toHaveBeenCalledWith(
        'La clase ha alcanzado su capacidad máxima para esa fecha.',
      );
    });
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });
});
