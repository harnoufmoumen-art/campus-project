import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { getApiUrl, tokenStore } from './api';
import { useAuth } from './auth';

/**
 * Live updates while the app is open (Socket.IO /realtime). Push notifications cover
 * the background case; this keeps timelines and task lists fresh in the foreground.
 */
export function useRealtime() {
  const { user } = useAuth();
  const qc = useQueryClient();
  useEffect(() => {
    if (!user) return;
    const socket = io(`${getApiUrl()}/realtime`, {
      transports: ['websocket'],
      auth: (cb) => void tokenStore.load().then((t) => cb({ token: t?.accessToken })),
    });
    const onTicket = (e: { ticket?: { id: string } }) => {
      void qc.invalidateQueries({ queryKey: ['tickets'] });
      if (e.ticket?.id) void qc.invalidateQueries({ queryKey: ['ticket', e.ticket.id] });
    };
    socket.on('ticket.updated', onTicket);
    socket.on('ticket.created', onTicket);
    socket.on('ticket.commented', onTicket);
    socket.on('notification.new', () => void qc.invalidateQueries({ queryKey: ['notifications'] }));
    return () => {
      socket.disconnect();
    };
  }, [user, qc]);
}
