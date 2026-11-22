'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import type { NotificationDto, RealtimeTicketEvent } from '@campus/api-client';
import { API_URL, tokenStore } from './api';
import { useAuth } from './auth';

interface RealtimeState {
  connected: boolean;
  /** Most recent ticket events (newest first) for the live feed. */
  feed: RealtimeTicketEvent[];
}
const Ctx = createContext<RealtimeState>({ connected: false, feed: [] });

/**
 * One Socket.IO connection per session (namespace /realtime). Ticket events invalidate
 * the TanStack Query caches so every open screen refreshes; notifications pop a toast.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [feed, setFeed] = useState<RealtimeTicketEvent[]>([]);

  useEffect(() => {
    if (!user) return;
    const socket: Socket = io(`${API_URL}/realtime`, {
      transports: ['websocket'],
      auth: (cb) => cb({ token: tokenStore.get()?.accessToken }),
      reconnectionDelayMax: 10_000,
    });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    const onTicket = (e: RealtimeTicketEvent) => {
      setFeed((f) => [e, ...f.filter((x) => !(x.ticket.id === e.ticket.id && x.cause === e.cause))].slice(0, 30));
      void qc.invalidateQueries({ queryKey: ['tickets'] });
      void qc.invalidateQueries({ queryKey: ['ticket', e.ticket.id] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    };
    socket.on('ticket.created', onTicket);
    socket.on('ticket.updated', onTicket);
    socket.on('ticket.commented', onTicket);
    socket.on('notification.new', (n: NotificationDto) => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
      toast(n.title, { description: n.body });
    });
    // Access tokens expire every 15 min: re-auth on reconnect uses the latest token (auth callback above).
    socket.on('error', () => socket.disconnect().connect());

    return () => {
      socket.disconnect();
    };
  }, [user, qc]);

  return <Ctx.Provider value={{ connected, feed }}>{children}</Ctx.Provider>;
}

export const useRealtime = () => useContext(Ctx);
