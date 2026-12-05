// Auth hook for Traffic Manager
// Integrates with Véxora Suite auth system

'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface User {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  avatar?: string;
  role: string;
}

interface Tenant {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  plan: string;
}

interface AuthState {
  user: User | null;
  tenant: Tenant | null;
  token: string | null;
  isLoading: boolean;
  setAuth: (user: User, tenant: Tenant, token: string) => void;
  clearAuth: () => void;
  setLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      tenant: null,
      token: null,
      isLoading: true,
      setAuth: (user, tenant, token) => set({ user, tenant, token, isLoading: false }),
      clearAuth: () => set({ user: null, tenant: null, token: null, isLoading: false }),
      setLoading: (isLoading) => set({ isLoading }),
    }),
    {
      name: 'vexora-auth',
      partialize: (state) => ({ user: state.user, tenant: state.tenant, token: state.token }),
    }
  )
);

export function useAuth() {
  const { user, tenant, token, isLoading, setAuth, clearAuth, setLoading } = useAuthStore();

  // Initialize from server on first load
  // In a real app, this would call an API to validate the token
  return {
    user,
    tenant,
    token,
    isLoading,
    isAuthenticated: !!user && !!token,
    setAuth,
    clearAuth,
    setLoading,
  };
}