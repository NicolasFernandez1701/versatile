import { create } from 'zustand';
import type { AuthState } from './auth.types';

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  role: null,
  activeRole: null,
  current_studio_id: null,
  membership: null,
  memberships: [],
  isAuthenticated: false,
  isLoading: true,

  setUser: (user) => {
    const memberships = user?.memberships ?? (user?.membership ? [user.membership] : []);
    const previousActiveRole = get().activeRole;
    const previousStudioId = get().current_studio_id;

    // Preserve the currently active membership if it still exists after refresh.
    // This prevents adding a secondary role (e.g. admin self-adding as teacher)
    // from silently switching the active role away from the previous one.
    const preservedMembership =
      previousActiveRole && previousStudioId
        ? (memberships.find(
            (m) => m.studio_id === previousStudioId && m.role === previousActiveRole
          ) ?? null)
        : null;

    const firstMembership = preservedMembership ?? memberships[0] ?? null;

    set({
      user,
      isAuthenticated: !!user,
      memberships,
      activeRole: firstMembership?.role ?? null,
      // Role comes only from server-derived data: the active membership or the
      // profile row. user_metadata is client-controlled and untrusted, so it is
      // never a role source (audit finding #7).
      role: firstMembership?.role ?? user?.profile?.role ?? null,
      current_studio_id: firstMembership?.studio_id ?? null,
      membership: firstMembership
    });
  },

  setRole: (role) => set({ role }),

  setActiveRole: (role) => {
    const { memberships } = get();
    const membership = memberships.find((m) => m.role === role) ?? null;

    set({
      activeRole: role,
      role,
      membership,
      current_studio_id: membership?.studio_id ?? null
    });
  },

  setLoading: (isLoading) => set({ isLoading }),

  logout: () =>
    set({
      user: null,
      role: null,
      activeRole: null,
      isAuthenticated: false,
      current_studio_id: null,
      membership: null,
      memberships: []
    }),

  getCurrentStudioId: () => get().current_studio_id
}));

// Auto-reset role-dependent stores whenever the active role changes.
// Dynamic import avoids a circular dependency: useUsersStore already imports useAuthStore.
let previousActiveRole = useAuthStore.getState().activeRole;
import('../../core/store/useUsersStore').then(({ useUsersStore }) => {
  useAuthStore.subscribe((state) => {
    const currentActiveRole = state.activeRole;
    if (currentActiveRole !== previousActiveRole) {
      previousActiveRole = currentActiveRole;
      useUsersStore.getState().reset();
    }
  });
});
