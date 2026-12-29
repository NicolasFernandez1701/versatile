import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStudentOnboarding } from './useStudentOnboarding';

const mockShowError = vi.hoisted(() => vi.fn());
const mockSaveStudentOnboardingDetails = vi.hoisted(() => vi.fn());
const mockUpdatePassword = vi.hoisted(() => vi.fn());
const mockSetSearchParams = vi.hoisted(() => vi.fn());
const mockUseAuthStore = vi.hoisted(() => vi.fn());
let currentStep = '1';

vi.mock('@/core/services', () => ({
  usersService: {
    saveStudentOnboardingDetails: mockSaveStudentOnboardingDetails,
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

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useSearchParams: () => [new URLSearchParams({ step: currentStep }), mockSetSearchParams],
  };
});

describe('useStudentOnboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentStep = '1';
    mockSaveStudentOnboardingDetails.mockResolvedValue(undefined);
    mockUseAuthStore.mockReturnValue({ user: { id: 'user-001' } });
  });

  it('exposes exactly 5 steps and no password step', () => {
    const { result } = renderHook(() => useStudentOnboarding());

    expect(result.current.totalSteps).toBe(5);
    expect(result.current.step).toBe(1);
    expect('passwordStep' in result.current).toBe(false);
  });

  it('advances from step 1 to step 2 after validating personal data', async () => {
    const { result } = renderHook(() => useStudentOnboarding());

    act(() => {
      result.current.setDocumentId('12345678');
      result.current.dateInput.setValue('25/10/1990');
      result.current.setAddress('Av. Siempre Viva 123');
      result.current.setEmergencyName('Jane Doe');
      result.current.setEmergencyPhone('555-1234');
    });

    await act(async () => {
      await result.current.handleNext();
    });

    expect(mockShowError).not.toHaveBeenCalled();
    expect(mockUpdatePassword).not.toHaveBeenCalled();
    expect(mockSetSearchParams).toHaveBeenCalledWith({ step: '2' });
  });

  it('does not advance past the last step (step 5)', async () => {
    currentStep = '5';

    const { result } = renderHook(() => useStudentOnboarding());

    await act(async () => {
      await result.current.handleNext();
    });

    expect(mockSetSearchParams).not.toHaveBeenCalled();
    expect(mockShowError).not.toHaveBeenCalled();
  });

  it('submits with formatted birth_date and all legal agreements checked', async () => {
    currentStep = '5';

    const { result } = renderHook(() => useStudentOnboarding());

    act(() => {
      result.current.setDocumentId('12345678');
      result.current.dateInput.setValue('25/10/1990');
      result.current.setAge('35');
      result.current.setAddress('Av. Siempre Viva 123');
      result.current.setOccupation('Developer');
      result.current.setEmergencyName('Jane Doe');
      result.current.setEmergencyPhone('555-1234');
      result.current.setChronicDiseases('None');
      result.current.setAllergies('None');
      result.current.setRecentInjuries('None');
      result.current.setMedications('None');
      result.current.setCurrentlyActive(true);
      result.current.setTrainingExperience('1 year');
      result.current.setDailyActivity('sentado');
      result.current.handleObjectiveToggle('Tonificar');
      result.current.setPreferredSchedule('tarde');
      result.current.setAgreedData(true);
      result.current.setAgreedMedical(true);
      result.current.setAgreedRules(true);
      result.current.setAgreedImage(true);
    });

    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: '' },
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockSaveStudentOnboardingDetails).toHaveBeenCalledTimes(1);
    expect(mockSaveStudentOnboardingDetails).toHaveBeenCalledWith(
      expect.objectContaining({
        document_id: '12345678',
        birth_date: '1990-10-25',
        age: 35,
        address: 'Av. Siempre Viva 123',
        main_objectives: ['Tonificar'],
        agreed_to_data_protection: true,
        agreed_to_medical_exoneration: true,
        agreed_to_facility_rules: true,
        agreed_to_image_rights: true,
      }),
    );
    expect(mockSaveStudentOnboardingDetails.mock.calls[0]).toHaveLength(1);
    expect(window.location.href).toBe('/');

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('shows error and does not submit when legal agreements are missing', async () => {
    currentStep = '5';

    const { result } = renderHook(() => useStudentOnboarding());

    act(() => {
      result.current.setDocumentId('12345678');
      result.current.dateInput.setValue('25/10/1990');
      result.current.setAddress('Av. Siempre Viva 123');
      result.current.setEmergencyName('Jane Doe');
      result.current.setEmergencyPhone('555-1234');
      result.current.setAgreedData(false);
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockShowError).toHaveBeenCalledWith(
      'Debés aceptar los términos y condiciones obligatorios para continuar.',
    );
    expect(mockSaveStudentOnboardingDetails).not.toHaveBeenCalled();
  });
});
