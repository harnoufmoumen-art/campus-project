import { useCallback } from 'react';
import type { RoomByQrResponse } from '@campus/api-client';
import { api, isNetworkError } from './api';
import { roomFromCache, useBuildings, useCampuses, useFloors, useRooms } from './locations';

/**
 * Resolve a room QR code: the cached room list first (instant and works offline),
 * then GET /rooms/by-qr/:code (includes assets) when online.
 */
export function useResolveRoom() {
  const rooms = useRooms();
  const floors = useFloors();
  const buildings = useBuildings();
  const campuses = useCampuses();
  return useCallback(
    async (code: string): Promise<RoomByQrResponse | null> => {
      const cached = rooms.data?.find((r) => r.qrCode === code);
      const fromCache = cached ? roomFromCache(cached, floors.data, buildings.data, campuses.data) : null;
      try {
        return await api.rooms.byQr(code);
      } catch (e) {
        if (fromCache && isNetworkError(e)) return fromCache;
        if (isNetworkError(e)) return fromCache;
        return null; // 404: not a room of this institution
      }
    },
    [rooms.data, floors.data, buildings.data, campuses.data],
  );
}
