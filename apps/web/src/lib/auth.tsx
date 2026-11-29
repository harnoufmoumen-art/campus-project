'use client';

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { LoginRequest, Role, UserDto } from '@campus/api-client';
import { api, tenantOverride, tokenStore } from './api';
import { setLocaleCookie } from './locale';

interface AuthState {
  user: UserDto | null | undefined; // undefined = loading
  isStaff: boolean;
  hasRole: (...roles: Role[]) => boolean;
  login: (body: LoginRequest) => Promise<UserDto>;
  logout: () => Promise<void>;
  refetch: () => void;
}

const STAFF: Role[] = ['SUPERVISOR', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'];
/** MANAGER (all-in-one operator) passes wherever a reporter, technician or supervisor does — same rule as the API. */
const MANAGER_ACTS_AS: Role[] = ['REPORTER', 'TECHNICIAN', 'SUPERVISOR'];
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const router = useRouter();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => (tokenStore.get() ? api.auth.me() : null),
    retry: false,
    staleTime: 5 * 60_000,
  });

  const login = useCallback(
    async (body: LoginRequest) => {
      const res = await api.auth.login(body);
      tokenStore.set(res);
      tenantOverride.set(null);
      qc.setQueryData(['me'], res.user);
      // Adopt the user's preferred language for the UI.
      setLocaleCookie(res.user.preferredLanguage);
      return res.user;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    const t = await tokenStore.get();
    try {
      await api.auth.logout(t?.refreshToken);
    } catch {
      /* ignore */
    }
    tokenStore.set(null);
    tenantOverride.set(null);
    qc.clear();
    router.replace('/login');
  }, [qc, router]);

  const user = me.isLoading ? undefined : me.isError ? null : (me.data ?? null);
  const value = useMemo<AuthState>(
    () => ({
      user,
      isStaff: !!user && STAFF.includes(user.role),
      hasRole: (...roles) =>
        !!user &&
        (user.role === 'SUPER_ADMIN' ||
          roles.includes(user.role) ||
          (user.role === 'MANAGER' && MANAGER_ACTS_AS.some((r) => roles.includes(r)))),
      login,
      logout,
      refetch: () => void me.refetch(),
    }),
    [user, login, logout, me],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
