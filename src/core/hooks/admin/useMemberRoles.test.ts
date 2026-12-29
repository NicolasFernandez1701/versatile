import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useMemberRoles } from './useMemberRoles';

const mockGetMemberRoles = vi.hoisted(() => vi.fn());
const mockAddMemberRole = vi.hoisted(() => vi.fn());
const mockRemoveMemberRole = vi.hoisted(() => vi.fn());
const mockFetchStudents = vi.hoisted(() => vi.fn());
const mockFetchTeachers = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    getMemberRoles: mockGetMemberRoles,
    addMemberRole: mockAddMemberRole,
    removeMemberRole: mockRemoveMemberRole,
  },
}));

vi.mock('@/core/store/useUsersStore', () => ({
  useUsersStore: Object.assign(
    (selector?: (state: { fetchStudents: typeof mockFetchStudents; fetchTeachers: typeof mockFetchTeachers }) => unknown) => {
      const state = { fetchStudents: mockFetchStudents, fetchTeachers: mockFetchTeachers };
      if (typeof selector === 'function') return selector(state);
      return state;
    },
    {
      getState: () => ({
        fetchStudents: mockFetchStudents,
        fetchTeachers: mockFetchTeachers,
      }),
    },
  ),
}));

const STUDIO_ID = 'studio-001';
const USER_ID = 'user-001';

describe('useMemberRoles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMemberRoles.mockResolvedValue(['student']);
    mockAddMemberRole.mockResolvedValue(undefined);
    mockRemoveMemberRole.mockResolvedValue(undefined);
    mockFetchStudents.mockResolvedValue(undefined);
    mockFetchTeachers.mockResolvedValue(undefined);
  });

  it('carga los roles del miembro al abrirse', async () => {
    const { result } = renderHook(() =>
      useMemberRoles({ studioId: STUDIO_ID, userId: USER_ID, isOpen: true }),
    );

    await waitFor(() => expect(result.current.loadingRoles).toBe(false));
    expect(mockGetMemberRoles).toHaveBeenCalledWith(STUDIO_ID, USER_ID);
    expect(result.current.roles).toEqual(['student']);
  });

  it('no consulta roles mientras el modal está cerrado', async () => {
    renderHook(() => useMemberRoles({ studioId: STUDIO_ID, userId: USER_ID, isOpen: false }));

    await waitFor(() => expect(mockGetMemberRoles).not.toHaveBeenCalled());
  });

  it('addRole llama al servicio, recarga los roles y refresca ambas listas', async () => {
    mockGetMemberRoles.mockResolvedValueOnce(['student']).mockResolvedValueOnce(['student', 'teacher']);
    const { result } = renderHook(() =>
      useMemberRoles({ studioId: STUDIO_ID, userId: USER_ID, isOpen: true }),
    );
    await waitFor(() => expect(result.current.roles).toEqual(['student']));

    act(() => {
      void result.current.addRole('teacher');
    });

    expect(mockAddMemberRole).toHaveBeenCalledWith(STUDIO_ID, USER_ID, 'teacher');
    await waitFor(() => expect(result.current.roles).toEqual(['student', 'teacher']));
    expect(mockFetchStudents).toHaveBeenCalled();
    expect(mockFetchTeachers).toHaveBeenCalled();
    expect(result.current.pendingAction).toBeNull();
  });

  it('removeRole llama al servicio, recarga los roles y refresca ambas listas', async () => {
    mockGetMemberRoles.mockResolvedValueOnce(['student', 'teacher']).mockResolvedValueOnce(['student']);
    const { result } = renderHook(() =>
      useMemberRoles({ studioId: STUDIO_ID, userId: USER_ID, isOpen: true }),
    );
    await waitFor(() => expect(result.current.roles).toEqual(['student', 'teacher']));

    act(() => {
      void result.current.removeRole('teacher');
    });

    expect(mockRemoveMemberRole).toHaveBeenCalledWith(STUDIO_ID, USER_ID, 'teacher');
    await waitFor(() => expect(result.current.roles).toEqual(['student']));
    expect(mockFetchStudents).toHaveBeenCalled();
    expect(mockFetchTeachers).toHaveBeenCalled();
  });

  it('guarda el error real y lo relanza cuando addRole falla', async () => {
    mockAddMemberRole.mockRejectedValueOnce(new Error('El usuario no es miembro de este estudio'));
    const { result } = renderHook(() =>
      useMemberRoles({ studioId: STUDIO_ID, userId: USER_ID, isOpen: true }),
    );
    await waitFor(() => expect(result.current.loadingRoles).toBe(false));

    let addPromise!: Promise<void>;
    act(() => {
      addPromise = result.current.addRole('teacher');
    });
    await expect(addPromise).rejects.toThrow('El usuario no es miembro de este estudio');
    await waitFor(() =>
      expect(result.current.error).toBe('El usuario no es miembro de este estudio'),
    );
    expect(mockFetchStudents).not.toHaveBeenCalled();
    expect(mockFetchTeachers).not.toHaveBeenCalled();
  });
});
