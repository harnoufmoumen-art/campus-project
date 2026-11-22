'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileAudio, PlayCircle } from 'lucide-react';
import type { TicketMediaDto } from '@campus/api-client';
import { useFormat } from '@/lib/format';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';

/**
 * Media is never mirrored in RTL (no flip classes here). Videos use the native
 * player with controls; audio notes get an <audio> element.
 */
function MediaThumb({ m, onOpen }: { m: TicketMediaDto; onOpen: () => void }) {
  const t = useTranslations('ticket');
  return (
    <button type="button" onClick={onOpen} className="group relative aspect-[4/3] w-full overflow-hidden rounded-md border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {m.type === 'IMAGE' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.thumbnailUrl ?? m.url} alt={t(m.kind === 'BEFORE' ? 'before' : 'after')} className="h-full w-full object-cover transition group-hover:scale-105" loading="lazy" />
      ) : m.type === 'VIDEO' ? (
        <>
          {m.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.thumbnailUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <video src={m.url} preload="metadata" muted className="h-full w-full object-cover" />
          )}
          <PlayCircle className="absolute inset-0 m-auto h-10 w-10 text-white drop-shadow" aria-hidden />
        </>
      ) : (
        <FileAudio className="absolute inset-0 m-auto h-8 w-8 text-muted-foreground" aria-hidden />
      )}
    </button>
  );
}

function Viewer({ m, onClose }: { m: TicketMediaDto | null; onClose: () => void }) {
  const t = useTranslations('ticket');
  const f = useFormat();
  return (
    <Dialog open={!!m} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogTitle>
          {m ? t(m.kind === 'BEFORE' ? 'before' : 'after') : ''}
          {m?.takenAt ? <span className="ms-2 text-sm font-normal text-muted-foreground">{f.dateTime(m.takenAt)}</span> : null}
        </DialogTitle>
        {m?.type === 'IMAGE' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.url} alt={t(m.kind === 'BEFORE' ? 'before' : 'after')} className="max-h-[75vh] w-full rounded-md object-contain" />
        ) : m?.type === 'VIDEO' ? (
          <video src={m.url} controls autoPlay playsInline className="max-h-[75vh] w-full rounded-md bg-black" />
        ) : m ? (
          <audio src={m.url} controls className="w-full" />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function MediaGallery({ media }: { media: TicketMediaDto[] }) {
  const t = useTranslations('ticket');
  const [open, setOpen] = useState<TicketMediaDto | null>(null);
  const before = media.filter((m) => m.kind === 'BEFORE');
  const after = media.filter((m) => m.kind === 'AFTER');

  if (!media.length) return <p className="text-sm text-muted-foreground">{t('noMedia')}</p>;

  return (
    <div className="grid gap-4">
      {/* Before / after side-by-side: Before at the inline start (right in Arabic), After at the end. */}
      <section aria-label={t('compare')} className="grid grid-cols-2 gap-4">
        {(
          [
            ['before', before],
            ['after', after],
          ] as const
        ).map(([k, list]) => (
          <div key={k}>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t(k)} <span className="tabular">({list.length})</span>
            </h4>
            {list.length ? (
              <div className="grid gap-2">
                <MediaThumb m={list[0]} onOpen={() => setOpen(list[0])} />
                {list.length > 1 ? (
                  <div className="grid grid-cols-3 gap-2">
                    {list.slice(1).map((m) => (
                      <MediaThumb key={m.id} m={m} onOpen={() => setOpen(m)} />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">{t('noMedia')}</div>
            )}
          </div>
        ))}
      </section>
      <Viewer m={open} onClose={() => setOpen(null)} />
    </div>
  );
}
