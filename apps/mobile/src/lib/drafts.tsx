import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { RoomByQrResponse, Severity } from '@campus/api-client';
import { deleteLocalMedia } from './media';
import type { LocalMedia } from './outbox/types';

/** In-progress report (reporter flow: scan → capture → details → submit). */
export interface ReportDraft {
  room?: RoomByQrResponse;
  media: LocalMedia[];
  categoryId?: string;
  severity?: Severity;
  title: string;
  description: string;
}
/** In-progress resolution (technician flow). */
export interface ResolveDraft {
  ticketId?: string;
  media: LocalMedia[];
}

interface Drafts {
  report: ReportDraft;
  setReport: (patch: Partial<ReportDraft>) => void;
  resetReport: (opts?: { deleteFiles?: boolean }) => void;
  resolve: ResolveDraft;
  setResolve: (patch: Partial<ResolveDraft>) => void;
  resetResolve: (opts?: { deleteFiles?: boolean }) => void;
}

const emptyReport = (): ReportDraft => ({ media: [], title: '', description: '' });
const Ctx = createContext<Drafts | null>(null);

export function DraftsProvider({ children }: { children: ReactNode }) {
  const [report, setReportState] = useState<ReportDraft>(emptyReport);
  const [resolve, setResolveState] = useState<ResolveDraft>({ media: [] });
  const value = useMemo<Drafts>(
    () => ({
      report,
      setReport: (p) => setReportState((s) => ({ ...s, ...p })),
      resetReport: ({ deleteFiles } = {}) => {
        if (deleteFiles) void deleteLocalMedia(report.media);
        setReportState(emptyReport());
      },
      resolve,
      setResolve: (p) => setResolveState((s) => ({ ...s, ...p })),
      resetResolve: ({ deleteFiles } = {}) => {
        if (deleteFiles) void deleteLocalMedia(resolve.media);
        setResolveState({ media: [] });
      },
    }),
    [report, resolve],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDrafts() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDrafts outside DraftsProvider');
  return c;
}
