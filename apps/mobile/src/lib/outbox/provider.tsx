import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { isNetworkError } from '../api';
import { deleteLocalMedia } from '../media';
import { outboxDb } from './db';
import { enqueue, isSyncing, onOutboxEvent, performOp, registerBackgroundSync, syncOutbox } from './sync';
import type { OutboxItem, OutboxOp } from './types';

interface OutboxState {
  items: OutboxItem[];
  pending: number;
  failed: number;
  syncing: boolean;
  online: boolean;
  /** Queue an operation (always used for media: uploads run in the background with retry). */
  enqueue: (op: OutboxOp) => Promise<OutboxItem>;
  /**
   * Try now when online; if offline or the network drops, queue it.
   * Returns 'done' or 'queued'. API errors (4xx) are thrown so the UI can show them.
   */
  runOrQueue: (op: OutboxOp) => Promise<'done' | 'queued'>;
  syncNow: () => void;
  retry: (id?: string) => Promise<void>;
  discard: (item: OutboxItem) => Promise<void>;
}
const Ctx = createContext<OutboxState | null>(null);

export function OutboxProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const reload = useCallback(async () => {
    setItems(await outboxDb.all());
    setSyncing(isSyncing());
  }, []);

  useEffect(() => {
    void outboxDb.recover().then(reload).then(() => syncOutbox());
    void registerBackgroundSync();
    const offEvents = onOutboxEvent((e) => {
      void reload();
      if (e.type === 'done') {
        // Refresh lists/details that the finished operation affects.
        void qc.invalidateQueries({ queryKey: ['tickets'] });
        if (e.resultId) void qc.invalidateQueries({ queryKey: ['ticket', e.resultId] });
      }
    });
    // Connectivity drives both the outbox and TanStack Query's online manager.
    const offNet = NetInfo.addEventListener((s) => {
      const isOnline = s.isConnected !== false && s.isInternetReachable !== false;
      setOnline(isOnline);
      onlineManager.setOnline(isOnline);
      if (isOnline) void syncOutbox();
    });
    const offApp = AppState.addEventListener('change', (st) => st === 'active' && void syncOutbox());
    const timer = setInterval(() => void syncOutbox(), 30_000);
    return () => {
      offEvents();
      offNet();
      offApp.remove();
      clearInterval(timer);
    };
  }, [qc, reload]);

  const runOrQueue = useCallback(
    async (op: OutboxOp) => {
      if (!online) {
        await enqueue(op);
        return 'queued' as const;
      }
      try {
        await performOp(op);
        return 'done' as const;
      } catch (e) {
        if (isNetworkError(e)) {
          await enqueue(op);
          return 'queued' as const;
        }
        throw e;
      }
    },
    [online],
  );

  const value = useMemo<OutboxState>(
    () => ({
      items,
      pending: items.filter((i) => i.status !== 'failed').length,
      failed: items.filter((i) => i.status === 'failed').length,
      syncing,
      online,
      enqueue,
      runOrQueue,
      syncNow: () => void syncOutbox(),
      retry: async (id) => {
        await outboxDb.retryFailed(id);
        await reload();
        void syncOutbox();
      },
      discard: async (item) => {
        await outboxDb.remove(item.id);
        if ('media' in item.op) await deleteLocalMedia(item.op.media);
        await reload();
      },
    }),
    [items, syncing, online, runOrQueue, reload],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOutbox() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useOutbox outside OutboxProvider');
  return c;
}
