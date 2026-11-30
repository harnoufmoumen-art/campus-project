import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { LoginRequest, UserDto } from '@campus/api-client';
import { api, onSessionExpired, tokenStore } from './api';
import { registerForPush, unregisterPush } from './notifications';

/** MANAGER (all-in-one) gets the technician tabs plus a Report tab. */
export type MobileRole = 'REPORTER' | 'TECHNICIAN' | 'MANAGER';
const MOBILE_ROLES: readonly string[] = ['REPORTER', 'TECHNICIAN', 'MANAGER'];

interface AuthState {
  /** undefined = loading, null = signed out */
  user: UserDto | null | undefined;
  role: MobileRole | null;
  login: (body: LoginRequest) => Promise<UserDto>;
  logout: () => Promise<void>;
  refresh: () => Promise<unknown>;
}
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => ((await tokenStore.load()) ? api.auth.me() : null),
    retry: false,
    staleTime: 10 * 60_000,
    // Keep the cached user when offline so the app opens without network.
    networkMode: 'offlineFirst',
  });

  useEffect(() => {
    onSessionExpired(() => {
      qc.setQueryData(['me'], null);
      router.replace('/login');
    });
  }, [qc]);

  // (Re)register the Expo push token whenever a mobile user is signed in.
  useEffect(() => {
    if (me.data && MOBILE_ROLES.includes(me.data.role)) void registerForPush();
  }, [me.data]);

  const login = useCallback(
    async (body: LoginRequest) => {
      const res = await api.auth.login(body);
      await tokenStore.set(res);
      qc.setQueryData(['me'], res.user);
      // Keep the language picked on the login screen. Adopting the profile language here
      // could flip RTL/LTR, which needs an app reload right after sign-in, and that reload
      // dropped users back on the login screen. The language can be changed in Profile.
      return res.user;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    const tokens = await tokenStore.load();
    const pushToken = await unregisterPush();
    try {
      await api.auth.logout(tokens?.refreshToken, pushToken ?? undefined);
    } catch {
      /* offline logout still clears local state */
    }
    await tokenStore.set(null);
    qc.clear();
    router.replace('/login');
  }, [qc]);

  const user = me.isLoading ? undefined : (me.data ?? null);
  const role: MobileRole | null = user && MOBILE_ROLES.includes(user.role) ? (user.role as MobileRole) : null;

  const value = useMemo<AuthState>(() => ({ user, role, login, logout, refresh: () => me.refetch() }), [user, role, login, logout, me]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
