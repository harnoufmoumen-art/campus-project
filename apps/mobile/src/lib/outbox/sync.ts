import * as BackgroundFetch from 'expo-background-fetch';
import * as FileSystem from 'expo-file-system';
import * as TaskManager from 'expo-task-manager';
import NetInfo from '@react-native-community/netinfo';
import type { MediaInput } from '@campus/api-client';
import { api, tokenStore } from '../api';
import { deleteLocalMedia } from '../media';
import { outboxDb } from './db';
import { backoffMs, isRetryable, type LocalMedia, type OutboxItem, type OutboxOp } from './types';

type Listener = (e: { type: 'changed' } | { type: 'done'; item: OutboxItem; resultId?: string }) => void;
const listeners = new Set<Listener>();
export const onOutboxEvent = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const emit: Listener = (e) => listeners.forEach((l) => l(e));

/** Upload one file straight to S3/MinIO with a fresh pre-signed URL (URLs expire, keys don't). */
async function uploadMedia(m: LocalMedia): Promise<string> {
  const info = await FileSystem.getInfoAsync(m.localUri);
  if (!info.exists) throw Object.assign(new Error('Local file missing'), { statusCode: 410 });
  const target = await api.media.uploadUrl({ contentType: m.mime, kind: m.kind, sizeBytes: info.size, fileName: m.localUri.split('/').pop() });
  const res = await FileSystem.uploadAsync(target.uploadUrl, m.localUri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': m.mime },
    // iOS keeps the transfer going if the app is backgrounded mid-upload.
    sessionType: FileSystem.FileSystemSessionType.BACKGROUND,
  });
  if (res.status < 200 || res.status >= 300) throw Object.assign(new Error(`Upload failed (${res.status})`), { statusCode: res.status });
  return target.key;
}

const toInput = (m: LocalMedia): MediaInput => ({ key: m.key!, type: m.type, takenAt: m.takenAt, lat: m.lat, lng: m.lng });

/** Execute an operation against the API (media must already have keys). */
export async function performOp(op: OutboxOp): Promise<string | undefined> {
  switch (op.kind) {
    case 'createTicket':
      return (await api.tickets.create({ ...op.body, media: op.media.map(toInput) })).id;
    case 'resolve':
      await api.tickets.resolve(op.ticketId, op.note, op.media.map(toInput));
      return op.ticketId;
    case 'comment':
      await api.tickets.comment(op.ticketId, op.body, op.isInternal);
      return op.ticketId;
    case 'action': {
      const p = op.payload ?? {};
      if (op.action === 'accept') await api.tickets.accept(op.ticketId);
      else if (op.action === 'decline') await api.tickets.decline(op.ticketId, p.reason ?? '');
      else if (op.action === 'start') await api.tickets.start(op.ticketId);
      else if (op.action === 'hold') await api.tickets.hold(op.ticketId, p.reason ?? '');
      else if (op.action === 'verify') await api.tickets.verify(op.ticketId, p.decision ?? 'confirm', p.reason);
      else if (op.action === 'rate') await api.tickets.rate(op.ticketId, p.score ?? 5, p.comment);
      return op.ticketId;
    }
  }
}

async function processItem(item: OutboxItem): Promise<void> {
  await outboxDb.setStatus(item.id, 'running');
  emit({ type: 'changed' });
  const op = item.op;
  try {
    if (op.kind === 'createTicket' || op.kind === 'resolve') {
      for (const m of op.media) {
        if (m.key) continue;
        m.key = await uploadMedia(m);
        await outboxDb.updateOp(item.id, op); // persist progress: never re-upload a finished file
      }
    }
    const resultId = await performOp(op);
    await outboxDb.remove(item.id);
    if (op.kind === 'createTicket' || op.kind === 'resolve') await deleteLocalMedia(op.media);
    emit({ type: 'done', item, resultId });
  } catch (e) {
    const attempts = item.attempts + 1;
    const message = (e as Error)?.message ?? String(e);
    if (isRetryable(e)) {
      await outboxDb.setStatus(item.id, 'pending', { attempts, lastError: message, nextAttemptAt: Date.now() + backoffMs(attempts) });
    } else {
      await outboxDb.setStatus(item.id, 'failed', { attempts, lastError: message });
    }
  } finally {
    emit({ type: 'changed' });
  }
}

let running: Promise<void> | null = null;

/** Single-flight sync of all due items, oldest first. Safe to call often. */
export function syncOutbox(): Promise<void> {
  running ??= (async () => {
    try {
      const net = await NetInfo.fetch();
      if (net.isConnected === false || !(await tokenStore.load())) return;
      for (const item of await outboxDb.due()) await processItem(item);
    } finally {
      running = null;
    }
  })();
  return running;
}

export const isSyncing = () => running !== null;

export async function enqueue(op: OutboxOp) {
  const item = await outboxDb.add(op);
  emit({ type: 'changed' });
  void syncOutbox();
  return item;
}

// ── Background sync (Android WorkManager / iOS BGTaskScheduler via expo-background-fetch) ──
export const BACKGROUND_SYNC_TASK = 'campus-outbox-sync';

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    const before = (await outboxDb.due()).length;
    if (!before) return BackgroundFetch.BackgroundFetchResult.NoData;
    await syncOutbox();
    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundSync() {
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (status !== BackgroundFetch.BackgroundFetchStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) return;
    await BackgroundFetch.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: 15 * 60, stopOnTerminate: false, startOnBoot: true });
  } catch (e) {
    console.warn('[outbox] background sync not registered', e);
  }
}
