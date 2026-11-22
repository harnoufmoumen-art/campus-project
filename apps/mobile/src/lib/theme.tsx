import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { Severity, TicketStatus } from '@campus/api-client';

/** Same brand palette as the web dashboard (apps/web/src/app/globals.css), as hex for RN. */
const light = {
  background: '#F6F8FB',
  card: '#FFFFFF',
  text: '#0F172A',
  muted: '#475569',
  border: '#D5DCE6',
  primary: '#11399A',
  onPrimary: '#FFFFFF',
  primarySoft: '#E6EDFB',
  danger: '#B91C1C',
  success: '#15803D',
  warning: '#C2410C',
  overlay: 'rgba(0,0,0,0.55)',
};
const dark: typeof light = {
  background: '#0A0F1C',
  card: '#111A2C',
  text: '#F1F5F9',
  muted: '#A6B3C7',
  border: '#243049',
  primary: '#5B9BF8',
  onPrimary: '#0A0F1C',
  primarySoft: '#1B2A47',
  danger: '#F87171',
  success: '#4ADE80',
  warning: '#FB923C',
  overlay: 'rgba(0,0,0,0.7)',
};
export type Palette = typeof light;

/** [solid, text-on-tint] per status — grey new, blue assigned, orange in progress, purple hold, teal resolved, green closed. */
const STATUS_LIGHT: Record<TicketStatus, [string, string]> = {
  NEW: ['#6B7A90', '#334155'],
  ASSIGNED: ['#2F6FEB', '#1E3A8A'],
  ACCEPTED: ['#0EA5E9', '#075985'],
  IN_PROGRESS: ['#F97316', '#9A3412'],
  ON_HOLD: ['#9B5DE5', '#5B21B6'],
  RESOLVED: ['#0D9488', '#115E59'],
  CLOSED: ['#16A34A', '#166534'],
  REOPENED: ['#F97316', '#9A3412'],
  CANCELLED: ['#94A3B8', '#475569'],
  DUPLICATE: ['#94A3B8', '#475569'],
};
const STATUS_DARK: Record<TicketStatus, [string, string]> = {
  NEW: ['#8796AD', '#CBD5E1'],
  ASSIGNED: ['#5B9BF8', '#BFDBFE'],
  ACCEPTED: ['#38BDF8', '#BAE6FD'],
  IN_PROGRESS: ['#FB923C', '#FED7AA'],
  ON_HOLD: ['#B38BF5', '#E9D5FF'],
  RESOLVED: ['#2DD4BF', '#99F6E4'],
  CLOSED: ['#4ADE80', '#BBF7D0'],
  REOPENED: ['#FB923C', '#FED7AA'],
  CANCELLED: ['#64748B', '#CBD5E1'],
  DUPLICATE: ['#64748B', '#CBD5E1'],
};
const SEVERITY: Record<Severity, string> = { LOW: '#64748B', MEDIUM: '#2F6FEB', HIGH: '#EA580C', CRITICAL: '#DC2626' };

export type ThemePref = 'system' | 'light' | 'dark';
const PREF_KEY = 'cm.theme';

interface ThemeCtx {
  colors: Palette;
  dark: boolean;
  pref: ThemePref;
  setPref: (p: ThemePref) => void;
  status: (s: TicketStatus) => { solid: string; text: string; tint: string };
  severity: (s: Severity) => string;
}
const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => {
    void AsyncStorage.getItem(PREF_KEY).then((p) => p && setPrefState(p as ThemePref));
  }, []);
  const isDark = pref === 'dark' || (pref === 'system' && system === 'dark');
  const value = useMemo<ThemeCtx>(() => {
    const st = isDark ? STATUS_DARK : STATUS_LIGHT;
    return {
      colors: isDark ? dark : light,
      dark: isDark,
      pref,
      setPref: (p) => {
        setPrefState(p);
        void AsyncStorage.setItem(PREF_KEY, p);
      },
      status: (s) => ({ solid: st[s][0], text: st[s][1], tint: `${st[s][0]}${isDark ? '33' : '22'}` }),
      severity: (s) => SEVERITY[s],
    };
  }, [isDark, pref]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTheme outside ThemeProvider');
  return c;
}

/** Minimum touch target (Material 48dp / Apple 44pt). */
export const TOUCH = 48;
export const RADIUS = 12;
