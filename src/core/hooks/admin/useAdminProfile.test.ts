import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAdminProfile } from './useAdminProfile';
import type { AppUser } from '@/core/types/auth.types';

const mockUpdateMemberProfile = vi.hoisted(() => vi.fn());
const mockGetCurrentUser = vi.hoisted(() => vi.fn());
const mockLogoutService = vi.hoisted(() => vi.fn());
const mockShowSuccess = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());
const mockSetUser = vi.hoisted(() => vi.fn());
const mockClearSession = vi.hoisted(() => vi.fn());
const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseAuthStore = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    updateMemberProfile: mockUpdateMemberProfile,
  },
  authService: {
    getCurrentUser: mockGetCurrentUser,
    logout: mockLogoutService,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({
    showSuccess: mockShowSuccess,
    showError: mockShowError,
  }),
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

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

const adminUser = {
  id: 'admin-001',
  email: 'admin@test.com',
  profile: {
    role: 'admin',
    full_name: 'Nico Admin',
    phone: '1155554444',
    has_completed_onboarding: true,
  },
} as unknown as AppUser;

const teacherUser = {
  id: 'teacher-001',
  email: 'profe@test.com',
  profile: {
    role: 'teacher',
    full_name: 'Ana Profe',
    has_completed_onboarding: true,
  },
} as unknown as AppUser;

const refreshedUser = {
  id: 'admin-001',
  email: 'admin@test.com',
  profile: {
    role: 'admin',
    full_name: 'Nico Actualizado',
    phone: '1155556666',
    has_completed_onboarding: true,
  },
} as unknown as AppUser;

function setupStore(user: AppUser | null) {
  mockUseAuthStore.mockReturnValue({
    user,
    setUser: mockSetUser,
    logout: mockClearSession,
  });
}

describe('useAdminProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupStore(adminUser);
    mockUpdateMemberProfile.mockResolvedValue(undefined);
    mockGetCurrentUser.mockResolvedValue(refreshedUser);
    mockLogoutService.mockResolvedValue(undefined);
  });

  it('initializes fields from the active profile', () => {
    const { result } = renderHook(() => useAdminProfile());

    expect(result.current.user).toBe(adminUser);
    expect(result.current.fullName).toBe('Nico Admin');
    expect(result.current.phone).toBe('1155554444');
    expect(result.current.saving).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('exposes admin gating for admin profiles and read-only state for others', () => {
    const { result } = renderHook(() => useAdminProfile());
    expect(result.current.isAdmin).toBe(true);

    setupStore(teacherUser);
    const { result: teacherResult } = renderHook(() => useAdminProfile());
    expect(teacherResult.current.isAdmin).toBe(false);
  });

  it('updates fullName and phone via setters', () => {
    const { result } = renderHook(() => useAdminProfile());

    act(() => {
      result.current.setFullName('Nico Editado');
      result.current.setPhone('1166667777');
    });

    expect(result.current.fullName).toBe('Nico Editado');
    expect(result.current.phone).toBe('1166667777');
  });

  it('saves trimmed fields, refreshes the session user and reports success', async () => {
    const { result } = renderHook(() => useAdminProfile());

    act(() => {
      result.current.setFullName('  Nico Actualizado  ');
      result.current.setPhone('  1155556666  ');
    });

    await act(async () => {
      await result.current.save();
    });

    expect(mockUpdateMemberProfile).toHaveBeenCalledWith('admin-001', {
      full_name: 'Nico Actualizado',
      phone: '1155556666',
    });
    expect(mockGetCurrentUser).toHaveBeenCalled();
    expect(mockSetUser).toHaveBeenCalledWith(refreshedUser);
    expect(mockShowSuccess).toHaveBeenCalledWith('Perfil actualizado con éxito.');
    expect(mockShowError).not.toHaveBeenCalled();
    expect(result.current.error).toBe('');
    expect(result.current.saving).toBe(false);
  });

  it('normalizes a blank phone to undefined', async () => {
    const { result } = renderHook(() => useAdminProfile());

    act(() => {
      result.current.setPhone('   ');
    });

    await act(async () => {
      await result.current.save();
    });

    expect(mockUpdateMemberProfile).toHaveBeenCalledWith('admin-001', {
      full_name: 'Nico Admin',
      phone: undefined,
    });
  });

  it('rejects an empty full name without calling the service', async () => {
    const { result } = renderHook(() => useAdminProfile());

    act(() => {
      result.current.setFullName('   ');
    });

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.error).toBe('El nombre completo es obligatorio.');
    expect(mockUpdateMemberProfile).not.toHaveBeenCalled();
    expect(mockShowSuccess).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  });

  it('surfaces service errors and stops saving', async () => {
    mockUpdateMemberProfile.mockRejectedValueOnce(new Error('Permiso denegado'));
    const { result } = renderHook(() => useAdminProfile());

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.error).toBe('Permiso denegado');
    expect(mockShowError).toHaveBeenCalledWith('Permiso denegado');
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  });

  it('skips setUser when the refresh returns null', async () => {
    mockGetCurrentUser.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useAdminProfile());

    await act(async () => {
      await result.current.save();
    });

    expect(mockUpdateMemberProfile).toHaveBeenCalled();
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(mockShowSuccess).toHaveBeenCalledWith('Perfil actualizado con éxito.');
  });

  it('logs out through the service, clears the session and navigates to login', async () => {
    const { result } = renderHook(() => useAdminProfile());

    await act(async () => {
      await result.current.logout();
    });

    expect(mockLogoutService).toHaveBeenCalled();
    expect(mockClearSession).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/login');
  });

  it('does not clear the session or navigate when logout fails', async () => {
    mockLogoutService.mockRejectedValueOnce(new Error('Sin conexión'));
    const { result } = renderHook(() => useAdminProfile());

    await act(async () => {
      await expect(result.current.logout()).rejects.toThrow('Sin conexión');
    });

    expect(mockLogoutService).toHaveBeenCalled();
    expect(mockClearSession).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
