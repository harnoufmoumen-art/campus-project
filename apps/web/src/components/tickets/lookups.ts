'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Shared reference data (cached 5 min) used by filters, dialogs and tables. */
export const useCategories = (all = false) =>
  useQuery({ queryKey: ['categories', { all }], queryFn: () => api.categories.list(all), staleTime: 5 * 60_000 });

export const useBuildings = () =>
  useQuery({ queryKey: ['buildings', 'all'], queryFn: () => api.buildings.list({ pageSize: 200 }), staleTime: 5 * 60_000, select: (d) => d.items });

export const useCampuses = () =>
  useQuery({ queryKey: ['campuses', 'all'], queryFn: () => api.campuses.list({ pageSize: 200 }), staleTime: 5 * 60_000, select: (d) => d.items });

export const useTechnicians = () =>
  useQuery({
    queryKey: ['users', 'technicians'],
    queryFn: () => api.users.list({ role: 'TECHNICIAN', active: true, pageSize: 200 }),
    staleTime: 60_000,
    select: (d) => d.items,
  });

export const useTeams = () => useQuery({ queryKey: ['teams'], queryFn: () => api.teams.list(), staleTime: 60_000 });
