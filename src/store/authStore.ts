import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';

export type UserRole = 'admin' | 'teacher' | 'parent' | 'student';

export const MAX_LINKED_ACCOUNTS = 3;

export interface UserData {
  uid: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  isFirstLogin?: boolean;
  displayName?: string;
  studentId?: string;
}

interface AuthState {
  user: any | null;
  userData: UserData | null;
  linkedAccounts: UserData[];
  isLoading: boolean;
  isHydrated: boolean;
  setUser: (user: any | null) => void;
  setUserData: (data: UserData | null) => void;
  addLinkedAccount: (data: UserData) => { ok: boolean; reason?: 'limit' | 'duplicate' };
  switchAccount: (username: string) => UserData | null;
  removeLinkedAccount: (username: string) => UserData | null;
  updateAccountDisplayName: (username: string, displayName: string) => void;
  setLoading: (loading: boolean) => void;
  setHydrated: (hydrated: boolean) => void;
  logout: () => UserData | null;
  logoutAll: () => void;
}

function upsertAccount(list: UserData[], account: UserData): UserData[] {
  const existingIdx = list.findIndex((a) => a.username === account.username);
  if (existingIdx >= 0) {
    const next = [...list];
    next[existingIdx] = {
      ...next[existingIdx],
      ...account,
      displayName: account.displayName || next[existingIdx].displayName,
    };
    return next;
  }
  if (list.length >= MAX_LINKED_ACCOUNTS) {
    return list;
  }
  return [...list, account];
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      userData: null,
      linkedAccounts: [],
      isLoading: false,
      isHydrated: false,
      setUser: (user) => set({ user }),
      setUserData: (userData) =>
        set((state) => {
          if (!userData) return { userData: null };
          const linkedAccounts = upsertAccount(state.linkedAccounts, userData);
          const mergedActive =
            linkedAccounts.find((a) => a.username === userData.username) || userData;
          return { userData: mergedActive, linkedAccounts };
        }),
      addLinkedAccount: (account) => {
        const current = get().linkedAccounts;
        if (current.some((a) => a.username === account.username)) {
          return { ok: false, reason: 'duplicate' };
        }
        if (current.length >= MAX_LINKED_ACCOUNTS) {
          return { ok: false, reason: 'limit' };
        }
        set({ linkedAccounts: [...current, account] });
        return { ok: true };
      },
      switchAccount: (username) => {
        const target = get().linkedAccounts.find((a) => a.username === username);
        if (!target) return null;
        set({ userData: target });
        return target;
      },
      removeLinkedAccount: (username) => {
        const state = get();
        const remaining = state.linkedAccounts.filter((a) => a.username !== username);
        const wasActive = state.userData?.username === username;
        if (!wasActive) {
          set({ linkedAccounts: remaining });
          return state.userData;
        }
        const nextActive = remaining[0] || null;
        if (!nextActive) {
          signOut(auth).catch(() => {});
          set({ user: null, userData: null, linkedAccounts: [] });
          return null;
        }
        set({ userData: nextActive, linkedAccounts: remaining });
        return nextActive;
      },
      updateAccountDisplayName: (username, displayName) =>
        set((state) => {
          const clean = displayName.trim();
          if (!clean) return state;
          const linkedAccounts = state.linkedAccounts.map((a) =>
            a.username === username ? { ...a, displayName: clean } : a
          );
          const userData =
            state.userData?.username === username
              ? { ...state.userData, displayName: clean }
              : state.userData;
          return { linkedAccounts, userData };
        }),
      setLoading: (isLoading) => set({ isLoading }),
      setHydrated: (isHydrated) => set({ isHydrated }),
      logout: () => {
        const state = get();
        const activeUsername = state.userData?.username;
        const remaining = activeUsername
          ? state.linkedAccounts.filter((a) => a.username !== activeUsername)
          : [];
        const nextActive = remaining[0] || null;
        if (!nextActive) {
          signOut(auth).catch(() => {});
          set({ user: null, userData: null, linkedAccounts: [] });
          return null;
        }
        set({ userData: nextActive, linkedAccounts: remaining });
        return nextActive;
      },
      logoutAll: () => {
        signOut(auth).catch(() => {});
        set({ user: null, userData: null, linkedAccounts: [] });
      },
    }),
    {
      name: 'tpq-auth-storage',
      partialize: (state) => ({
        user: state.user,
        userData: state.userData,
        linkedAccounts: state.linkedAccounts,
      }),
      onRehydrateStorage: () => (state, _error) => {
        if (state) {
          if (state.userData && (!state.linkedAccounts || state.linkedAccounts.length === 0)) {
            state.setUserData(state.userData);
          }
          state.setHydrated(true);
        }
      },
    }
  )
);
