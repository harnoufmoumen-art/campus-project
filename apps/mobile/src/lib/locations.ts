import { useQuery } from '@tanstack/react-query';
import type { BuildingDto, CampusDto, CategoryDto, FloorDto, RoomByQrResponse, RoomDto } from '@campus/api-client';
import { api } from './api';

/**
 * Location + category reference data, cached and persisted (7 days) so the reporter
 * can pick a room, resolve a scanned QR code and choose a category while offline.
 */
export const useRooms = () => useQuery({ queryKey: ['ref', 'rooms'], queryFn: () => api.rooms.list({ pageSize: 200 }), staleTime: 3600_000, select: (d) => d.items });
export const useBuildings = () => useQuery({ queryKey: ['ref', 'buildings'], queryFn: () => api.buildings.list({ pageSize: 200 }), staleTime: 3600_000, select: (d) => d.items });
export const useFloors = () => useQuery({ queryKey: ['ref', 'floors'], queryFn: () => api.floors.list({ pageSize: 200 }), staleTime: 3600_000, select: (d) => d.items });
export const useCampuses = () => useQuery({ queryKey: ['ref', 'campuses'], queryFn: () => api.campuses.list({ pageSize: 200 }), staleTime: 3600_000, select: (d) => d.items });
export const useCategories = () => useQuery({ queryKey: ['ref', 'categories'], queryFn: () => api.categories.list(), staleTime: 3600_000 });

/** Build a RoomByQrResponse from cached lists (offline QR resolution). */
export function roomFromCache(
  room: RoomDto,
  floors: FloorDto[] | undefined,
  buildings: BuildingDto[] | undefined,
  campuses: CampusDto[] | undefined,
): RoomByQrResponse | null {
  const floor = floors?.find((f) => f.id === room.floorId);
  const building = buildings?.find((b) => b.id === room.buildingId);
  const campus = campuses?.find((c) => c.id === room.campusId);
  if (!floor || !building || !campus) return null;
  return { ...room, floor, building, campus, assets: [] };
}

/** Map API category icon names (seed: bolt, droplet…) to Ionicons. */
export function categoryIcon(c: Pick<CategoryDto, 'icon' | 'code'>): string {
  const map: Record<string, string> = {
    bolt: 'flash',
    droplet: 'water',
    thermometer: 'thermometer',
    hammer: 'hammer',
    wifi: 'wifi',
    broom: 'sparkles',
    shield: 'shield-checkmark',
    dots: 'ellipsis-horizontal-circle',
  };
  return map[c.icon ?? ''] ?? 'construct';
}
