import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';

export type UserRole = 'admin' | 'teacher' | 'parent';

interface UserData {
  uid: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  isFirstLogin?: boolean;
}

interface AuthState {
  user: any | null;
  userData: UserData | null;
  isLoading: boolean;
  isHydrated: boolean;
  setUser: (user: any | null) => void;
  setUserData: (data: UserData | null) => void;
  setLoading: (loading: boolean) => void;
  setHydrated: (hydrated: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      userData: null,
      isLoading: false,
      isHydrated: false,
      setUser: (user) => set({ user }),
      setUserData: (userData) => set({ userData }),
      setLoading: (isLoading) => set({ isLoading }),
      setHydrated: (isHydrated) => set({ isHydrated }),
      logout: () => {
        signOut(auth).catch(() => {});
        set({ user: null, userData: null });
      },
    }),
    {
      name: 'tpq-auth-storage',
      partialize: (state) => ({ user: state.user, userData: state.userData }),
      onRehydrateStorage: () => (state, _error) => {
        state?.setHydrated(true);
      },
    }
  )
);
