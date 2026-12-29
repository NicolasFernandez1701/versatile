import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useTeacherOnboarding } from './useTeacherOnboarding';

const mockShowError = vi.hoisted(() => vi.fn());
const mockGetSpecialties = vi.hoisted(() => vi.fn());
const mockSaveTeacherOnboardingDetails = vi.hoisted(() => vi.fn());
const mockUpdatePassword = vi.hoisted(() => vi.fn());
const mockUseAuthStore = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    getSpecialties: mockGetSpecialties,
    saveTeacherOnboardingDetails: mockSaveTeacherOnboardingDetails,
    updatePassword: mockUpdatePassword,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showError: mockShowError }),
}));

vi.mock('@/core/store/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (state: ReturnType<typeof mockUseAuthStore>) => unknown) => {
      const state = mockUseAuthStore();
      if (typeof selector === 'function') return selector(state);
      return state;
    },
    { getState: () => mockUseAuthStore() },
  ),
}));

type TeacherOnboardingHook = ReturnType<typeof useTeacherOnboarding>;

function fillPersonalData(
  result: { current: TeacherOnboardingHook },
  data: { address?: string; birthDate?: string } = {},
) {
  act(() => {
    result.current.setAddress(data.address ?? 'Av. Siempre Viva 123');
    result.current.dateInput.setValue(data.birthDate ?? '25/10/1990');
  });
}

async function advanceToSpecialties(result: { current: TeacherOnboardingHook }) {
  fillPersonalData(result);
  await act(async () => {
    await result.current.handleNext();
  });
}

describe('useTeacherOnboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSpecialties.mockResolvedValue([
      { id: 'spec-001', name: 'Yoga' },
      { id: 'spec-002', name: 'Pilates' },
    ]);
    mockSaveTeacherOnboardingDetails.mockResolvedValue(undefined);
    mockUseAuthStore.mockReturnValue({ user: { id: 'teacher-001' } });
  });

  it('fetches specialties on mount', async () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    await waitFor(() => {
      expect(result.current.specialtiesList).toEqual([
        { id: 'spec-001', name: 'Yoga' },
        { id: 'spec-002', name: 'Pilates' },
      ]);
    });

    expect(mockGetSpecialties).toHaveBeenCalled();
  });

  it('exposes exactly 2 steps and no password step', () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    expect(result.current.totalSteps).toBe(2);
    expect(result.current.step).toBe(1);
    expect('passwordStep' in result.current).toBe(false);
  });

  it('advances from step 1 to step 2 with valid personal data, without updating the password', async () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    await advanceToSpecialties(result);

    expect(result.current.step).toBe(2);
    expect(mockShowError).not.toHaveBeenCalled();
    expect(mockUpdatePassword).not.toHaveBeenCalled();
  });

  it('blocks step 1 advance when address is empty', async () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    fillPersonalData(result, { address: '' });

    await act(async () => {
      await result.current.handleNext();
    });

    expect(mockShowError).toHaveBeenCalledWith('Completá tu dirección');
    expect(result.current.step).toBe(1);
  });

  it('blocks step 1 advance when birth date is incomplete', async () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    fillPersonalData(result, { birthDate: '25/10' });

    await act(async () => {
      await result.current.handleNext();
    });

    expect(mockShowError).toHaveBeenCalledWith(
      'La fecha de nacimiento debe tener el formato DD/MM/YYYY',
    );
    expect(result.current.step).toBe(1);
  });

  it('submits with selected specialties and formatted birth_date', async () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    await advanceToSpecialties(result);

    act(() => {
      result.current.toggleSpecialty('spec-001');
      result.current.toggleSpecialty('spec-002');
    });

    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: '' },
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockSaveTeacherOnboardingDetails).toHaveBeenCalledWith({
      address: 'Av. Siempre Viva 123',
      birth_date: '1990-10-25',
      specialties: ['spec-001', 'spec-002'],
    });
    expect(window.location.href).toBe('/teacher/dashboard');

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('shows error when submitting without specialties', async () => {
    const { result } = renderHook(() => useTeacherOnboarding());

    await advanceToSpecialties(result);

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockShowError).toHaveBeenCalledWith('Debés seleccionar al menos una especialidad');
    expect(mockSaveTeacherOnboardingDetails).not.toHaveBeenCalled();
  });

  it('surfaces the real database message instead of the generic fallback', async () => {
    // PostgrestError is a plain object, not an Error subclass: the generic
    // 'instanceof Error' check used to swallow the real cause.
    mockSaveTeacherOnboardingDetails.mockRejectedValueOnce({
      message: 'null value in column "studio_id" violates not-null constraint',
      code: '23502',
      details: null,
      hint: null,
    });

    const { result } = renderHook(() => useTeacherOnboarding());

    await advanceToSpecialties(result);

    act(() => {
      result.current.toggleSpecialty('spec-001');
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockShowError).toHaveBeenCalledWith(
      'null value in column "studio_id" violates not-null constraint',
    );
    expect(mockShowError).not.toHaveBeenCalledWith('Error guardando datos');
  });

  describe('specialties states (fail loud, no infinite spinner)', () => {
    it('marca ready cuando la lista carga con datos', async () => {
      const { result } = renderHook(() => useTeacherOnboarding());

      await waitFor(() => expect(result.current.specialtiesState).toBe('ready'));
    });

    it('marca empty cuando el estudio no tiene especialidades (DB recién reseteada)', async () => {
      mockGetSpecialties.mockResolvedValue([]);

      const { result } = renderHook(() => useTeacherOnboarding());

      await waitFor(() => expect(result.current.specialtiesState).toBe('empty'));
      expect(result.current.specialtiesList).toEqual([]);
    });

    it('marca error cuando la consulta falla en vez de tragarse el error', async () => {
      mockGetSpecialties.mockRejectedValueOnce(new Error('red caída'));

      const { result } = renderHook(() => useTeacherOnboarding());

      await waitFor(() => expect(result.current.specialtiesState).toBe('error'));
    });

    it('reintentar vuelve a consultar y sale del estado error', async () => {
      mockGetSpecialties.mockRejectedValueOnce(new Error('red caída'));

      const { result } = renderHook(() => useTeacherOnboarding());
      await waitFor(() => expect(result.current.specialtiesState).toBe('error'));

      mockGetSpecialties.mockResolvedValueOnce([{ id: 'spec-003', name: 'Boxeo' }]);
      await act(async () => {
        await result.current.retrySpecialties();
      });

      await waitFor(() => expect(result.current.specialtiesState).toBe('ready'));
      expect(mockGetSpecialties).toHaveBeenCalledTimes(2);
    });
  });
});
