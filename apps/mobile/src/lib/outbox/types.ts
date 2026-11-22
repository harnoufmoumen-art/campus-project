import type { MediaKind, MediaType, Severity } from '@campus/api-client';

/** A captured file waiting to be uploaded. `key` is set once the S3 upload succeeded. */
export interface LocalMedia {
  localUri: string;
  type: MediaType;
  mime: string;
  kind: MediaKind;
  sizeBytes?: number;
  takenAt: string;
  lat?: number;
  lng?: number;
  durationMs?: number;
  key?: string;
}

export type OutboxOp =
  | {
      kind: 'createTicket';
      body: {
        title: string;
        description?: string;
        categoryId: string;
        severity?: Severity;
        roomId?: string;
        campusId?: string;
        buildingId?: string;
        originalLanguage?: 'ar' | 'fr' | 'en';
      };
      media: LocalMedia[];
    }
  | { kind: 'resolve'; ticketId: string; note: string; media: LocalMedia[] }
  | { kind: 'comment'; ticketId: string; body: string; isInternal?: boolean }
  | {
      kind: 'action';
      ticketId: string;
      action: 'accept' | 'decline' | 'start' | 'hold' | 'verify' | 'rate';
      payload?: { reason?: string; decision?: 'confirm' | 'reject'; score?: number; comment?: string };
    };

export type OutboxStatus = 'pending' | 'running' | 'failed';

export interface OutboxItem {
  id: string;
  op: OutboxOp;
  status: OutboxStatus;
  attempts: number;
  lastError?: string | null;
  /** epoch ms — next time the item may be retried (exponential backoff) */
  nextAttemptAt: number;
  createdAt: number;
  /** ticket id once created (createTicket) */
  resultId?: string | null;
}

/** Exponential backoff: 5 s, 10 s, 20 s … capped at 15 min. */
export function backoffMs(attempts: number): number {
  return Math.min(15 * 60_000, 5_000 * 2 ** Math.max(0, attempts - 1));
}

/**
 * Errors worth retrying: network failures and 5xx/429. Validation and permission errors
 * (4xx) won't succeed on retry → the item is marked failed and shown to the user.
 */
export function isRetryable(e: unknown): boolean {
  const err = e as { statusCode?: number; name?: string; message?: string } | undefined;
  if (!err) return true;
  if (typeof err.statusCode === 'number') return err.statusCode >= 500 || err.statusCode === 429 || err.statusCode === 408;
  return true; // transport error (TypeError: Network request failed, timeouts…)
}
