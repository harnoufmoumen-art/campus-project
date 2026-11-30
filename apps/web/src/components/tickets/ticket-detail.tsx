'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Copy, ExternalLink, Lock, PauseCircle, Play, RotateCcw, Send, UserPlus, Wand2, XCircle } from 'lucide-react';
import { ApiRequestError, type Severity, type TicketDetail } from '@campus/api-client';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { SEVERITIES, STATUS_DOT } from '@/lib/status';
import { cn } from '@/lib/utils';
import { Bdi, EmptyState, ErrorState, LoadingState, Spinner } from '../common';
import { Button } from '../ui/button';
import { Badge } from '../ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Field, Input, Select, Textarea } from '../ui/form';
import { Checkbox, Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/menu';
import { AssignDialog, ReasonDialog } from './action-dialogs';
import { SeverityBadge, SlaBadge, StatusBadge } from './badges';
import { MediaGallery } from './media-gallery';

const OPEN = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'REOPENED'];

export function TicketDetailView({ id, inPanel }: { id: string; inPanel?: boolean }) {
  const t = useTranslations('ticket');
  const tl = useTranslations('tickets');
  const tc = useTranslations('common');
  const f = useFormat();
  const qc = useQueryClient();
  const ticket = useQuery({ queryKey: ['ticket', id], queryFn: () => api.tickets.get(id) });

  const [dialog, setDialog] = useState<null | 'assign' | 'hold' | 'reopen' | 'cancel' | 'duplicate' | 'priority'>(null);
  const done = (msg?: string) => {
    setDialog(null);
    if (msg) toast.success(msg);
    void qc.invalidateQueries({ queryKey: ['ticket', id] });
    void qc.invalidateQueries({ queryKey: ['tickets'] });
    void qc.invalidateQueries({ queryKey: ['ticket-audit', id] });
  };
  const action = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => done(tc('saved')) });

  if (ticket.isLoading) return <LoadingState rows={8} className="p-6" />;
  if (ticket.isError)
    return (
      <div className="p-6">
        <ErrorState error={ticket.error} onRetry={() => ticket.refetch()} />
      </div>
    );
  const tk = ticket.data!;
  const isOpen = OPEN.includes(tk.status);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b p-6 pe-14">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="tabular">#{f.num(tk.number, { useGrouping: false })}</span>
          <StatusBadge status={tk.status} />
          <SeverityBadge severity={tk.severity} />
          <SlaBadge status={tk.status} dueAt={tk.resolutionDueAt} breachedAt={tk.slaBreachedAt} createdAt={tk.createdAt} />
          {inPanel ? (
            <Link href={`/tickets/${tk.id}`} className="ms-auto inline-flex items-center gap-1 text-primary hover:underline">
              {t('openFull')}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
        <h2 className="mt-2 text-xl font-semibold">
          <Bdi>{tk.title}</Bdi>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          <Bdi>{f.tr(tk.category.name)}</Bdi> · <Location tk={tk} />
        </p>

        {/* Actions — the API enforces permissions and the state machine; errors come back localized. */}
        <div className="mt-4 flex flex-wrap gap-2">
          {isOpen ? (
            <Button size="sm" onClick={() => setDialog('assign')}>
              <UserPlus aria-hidden />
              {tk.assigneeId ? t('reassign') : t('assign')}
            </Button>
          ) : null}
          {isOpen ? (
            <Button size="sm" variant="outline" onClick={() => action.mutate(() => api.tickets.autoAssign(tk.id))} disabled={action.isPending}>
              <Wand2 aria-hidden />
              {t('autoAssign')}
            </Button>
          ) : null}
          {tk.status === 'RESOLVED' ? (
            <>
              <Button size="sm" onClick={() => action.mutate(() => api.tickets.verify(tk.id, 'confirm'))} disabled={action.isPending}>
                <CheckCircle2 aria-hidden />
                {t('approveClosure')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDialog('reopen')}>
                <RotateCcw aria-hidden />
                {t('reopen')}
              </Button>
            </>
          ) : null}
          {['ACCEPTED', 'ON_HOLD', 'REOPENED'].includes(tk.status) ? (
            <Button size="sm" variant="outline" onClick={() => action.mutate(() => api.tickets.start(tk.id))} disabled={action.isPending}>
              <Play className="flip-rtl" aria-hidden />
              {t('start')}
            </Button>
          ) : null}
          {tk.status === 'IN_PROGRESS' ? (
            <Button size="sm" variant="outline" onClick={() => setDialog('hold')}>
              <PauseCircle aria-hidden />
              {t('hold')}
            </Button>
          ) : null}
          {isOpen ? (
            <Button size="sm" variant="outline" onClick={() => setDialog('priority')}>
              {t('changePriority')}
            </Button>
          ) : null}
          {['NEW', 'ASSIGNED', 'ACCEPTED'].includes(tk.status) ? (
            <Button size="sm" variant="outline" onClick={() => setDialog('duplicate')}>
              <Copy aria-hidden />
              {t('markDuplicate')}
            </Button>
          ) : null}
          {isOpen ? (
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog('cancel')}>
              <XCircle aria-hidden />
              {t('cancelTicket')}
            </Button>
          ) : null}
        </div>
      </header>

      <Tabs defaultValue="details" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-6 mt-4 self-start">
          <TabsTrigger value="details">{t('details')}</TabsTrigger>
          <TabsTrigger value="timeline">{t('timeline')}</TabsTrigger>
          <TabsTrigger value="comments">
            {t('comments')} <span className="tabular text-xs">({f.num(tk.comments.length)})</span>
          </TabsTrigger>
          <TabsTrigger value="audit">{t('audit')}</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
          <TabsContent value="details" className="grid gap-6">
            <MediaGallery media={tk.media} />
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <Info label={t('reportedBy')} value={<Bdi>{tk.reporter.fullName}</Bdi>} />
              <Info label={tl('assignee')} value={<Bdi>{tk.assignee?.fullName ?? tl('unassigned')}</Bdi>} />
              <Info label={t('dueAt')} value={f.dateTime(tk.resolutionDueAt)} />
              <Info label={tc('status')} value={<StatusBadge status={tk.status} />} />
              {tk.asset ? <Info label={tc('asset')} value={<Bdi>{`${tk.asset.code} · ${f.tr(tk.asset.name)}`}</Bdi>} /> : null}
              {tk.rating ? <Info label={t('rating')} value={`${f.num(tk.rating.score)} / ${f.num(5)}`} /> : null}
            </dl>
            {tk.description ? (
              <section>
                <h4 className="mb-1 text-sm font-semibold">{t('description')}</h4>
                {/* dir="auto": the reporter may have written in a different language than the UI */}
                <p dir="auto" className="whitespace-pre-line text-sm">
                  {tk.description}
                </p>
              </section>
            ) : null}
            {tk.resolutionNote ? (
              <section>
                <h4 className="mb-1 text-sm font-semibold">{t('resolutionNote')}</h4>
                <p dir="auto" className="whitespace-pre-line text-sm">
                  {tk.resolutionNote}
                </p>
              </section>
            ) : null}
          </TabsContent>
          <TabsContent value="timeline">
            <Timeline tk={tk} />
          </TabsContent>
          <TabsContent value="comments">
            <Comments tk={tk} onPosted={() => done()} />
          </TabsContent>
          <TabsContent value="audit">
            <Audit id={tk.id} />
          </TabsContent>
        </div>
      </Tabs>

      <AssignDialog
        open={dialog === 'assign'}
        onOpenChange={(v) => !v && setDialog(null)}
        pending={action.isPending}
        onSubmit={(techId, note) => action.mutate(() => api.tickets.assign(tk.id, techId, note))}
      />
      <ReasonDialog open={dialog === 'hold'} onOpenChange={(v) => !v && setDialog(null)} title={t('hold')} pending={action.isPending} onSubmit={(r) => action.mutate(() => api.tickets.hold(tk.id, r))} />
      <ReasonDialog open={dialog === 'reopen'} onOpenChange={(v) => !v && setDialog(null)} title={t('reopen')} pending={action.isPending} onSubmit={(r) => action.mutate(() => api.tickets.verify(tk.id, 'reject', r))} />
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(v) => !v && setDialog(null)}
        title={t('cancelTicket')}
        destructive
        pending={action.isPending}
        onSubmit={(r) => action.mutate(() => api.tickets.cancel(tk.id, r))}
      />
      <PriorityDialog open={dialog === 'priority'} onOpenChange={(v) => !v && setDialog(null)} current={tk.severity} pending={action.isPending} onSubmit={(s, r) => action.mutate(() => api.tickets.changeSeverity(tk.id, s, r))} />
      <DuplicateDialog open={dialog === 'duplicate'} onOpenChange={(v) => !v && setDialog(null)} pending={action.isPending} onSubmit={(origId) => action.mutate(() => api.tickets.markDuplicate(tk.id, origId))} />
    </div>
  );
}

function Location({ tk }: { tk: TicketDetail }) {
  const f = useFormat();
  const parts = [tk.room ? `${tk.room.code} — ${f.tr(tk.room.name)}` : null, tk.floor ? f.tr(tk.floor.name) : null, tk.building ? f.tr(tk.building.name) : null, f.tr(tk.campus.name)].filter(Boolean);
  // Each part isolated so Arabic names and Latin codes ("القاعة B204") don't reorder.
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i ? ' · ' : ''}
          <Bdi>{p}</Bdi>
        </span>
      ))}
    </>
  );
}

function Info({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}

function Timeline({ tk }: { tk: TicketDetail }) {
  const f = useFormat();
  const t = useTranslations('ticket');
  const ts = useTranslations('domain.status');
  return (
    <ol className="relative ms-2 border-s ps-6">
      {tk.history.map((h) => (
        <li key={h.id} className="mb-5 last:mb-0">
          <span className={cn('absolute -start-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-background', STATUS_DOT[h.toStatus])} aria-hidden />
          <p className="text-sm">
            {h.fromStatus ? (
              <>
                <span className="text-muted-foreground">{ts(h.fromStatus)}</span>
                <span aria-hidden> → </span>
              </>
            ) : null}
            <span className="font-medium">{ts(h.toStatus)}</span>
          </p>
          {h.reason ? (
            <p dir="auto" className="mt-0.5 text-sm text-muted-foreground">
              {h.reason}
            </p>
          ) : null}
          <p className="mt-0.5 text-xs text-muted-foreground">
            {f.dateTime(h.createdAt)} · {h.actorId ? (h.actorId === tk.reporterId ? <Bdi>{tk.reporter.fullName}</Bdi> : h.actorId === tk.assigneeId ? <Bdi>{tk.assignee?.fullName}</Bdi> : '') : t('system')}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Comments({ tk, onPosted }: { tk: TicketDetail; onPosted: () => void }) {
  const t = useTranslations('ticket');
  const f = useFormat();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const post = useMutation({
    mutationFn: () => api.tickets.comment(tk.id, body.trim(), internal),
    onSuccess: () => {
      setBody('');
      onPosted();
    },
  });
  return (
    <div className="grid gap-4">
      {!tk.comments.length ? (
        <p className="text-sm text-muted-foreground">{t('noComments')}</p>
      ) : (
        <ul className="grid gap-3">
          {tk.comments.map((c) => (
            <li key={c.id} className={cn('rounded-md border p-3', c.isInternal && 'border-status-hold/40 bg-status-hold/5')}>
              <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  <Bdi>{c.author.fullName}</Bdi>
                </span>
                <span>{f.dateTime(c.createdAt)}</span>
                {c.isInternal ? (
                  <Badge className="bg-status-hold/15 text-status-hold-fg ring-status-hold/30">
                    <Lock className="h-3 w-3" aria-hidden />
                    {t('internal')}
                  </Badge>
                ) : null}
              </div>
              <p dir="auto" className="whitespace-pre-line text-sm">
                {c.body}
              </p>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) post.mutate();
        }}
      >
        <Textarea dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('addComment')} aria-label={t('addComment')} maxLength={5000} />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm" title={t('internalHint')}>
            <Checkbox checked={internal} onCheckedChange={(v) => setInternal(v === true)} />
            {t('internal')} <span className="text-xs text-muted-foreground">({t('internalHint')})</span>
          </label>
          <Button type="submit" size="sm" disabled={!body.trim() || post.isPending}>
            {post.isPending ? <Spinner /> : <Send className="flip-rtl" aria-hidden />}
            {t('send')}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Audit({ id }: { id: string }) {
  const t = useTranslations('ticket');
  const f = useFormat();
  const audit = useQuery({ queryKey: ['ticket-audit', id], queryFn: () => api.tickets.audit(id) });
  if (audit.isLoading) return <LoadingState rows={4} />;
  if (audit.isError) return <ErrorState error={audit.error} onRetry={() => audit.refetch()} />;
  if (!audit.data?.length) return <EmptyState title={t('auditEmpty')} hint=" " />;
  return (
    <ul className="grid gap-2 text-sm">
      {audit.data.map((a) => (
        <li key={a.id} className="rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 text-xs">
              {a.action}
            </code>
            <span className="text-muted-foreground">
              <Bdi>{a.actor?.fullName ?? t('system')}</Bdi>
            </span>
            <span className="ms-auto text-xs text-muted-foreground">{f.dateTime(a.createdAt)}</span>
          </div>
          {a.before || a.after ? (
            <pre dir="ltr" className="mt-2 max-h-40 overflow-auto rounded bg-muted p-2 text-start text-xs">
              {JSON.stringify({ before: a.before, after: a.after }, null, 2)}
            </pre>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function PriorityDialog({
  open,
  onOpenChange,
  current,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  current: Severity;
  pending: boolean;
  onSubmit: (s: Severity, reason?: string) => void;
}) {
  const t = useTranslations('ticket');
  const tc = useTranslations('common');
  const tsev = useTranslations('domain.severity');
  const [sev, setSev] = useState<Severity>(current);
  const [reason, setReason] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(sev, reason.trim() || undefined);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('changePriority')}</DialogTitle>
          </DialogHeader>
          <Field label={tc('severity')} htmlFor="sev">
            <Select id="sev" value={sev} onChange={(e) => setSev(e.target.value as Severity)}>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {tsev(s)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tc('reason')} htmlFor="sev-r">
            <Input id="sev-r" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type="submit" disabled={pending || sev === current}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Resolve the original ticket by its number, then mark as duplicate (API validates). */
function DuplicateDialog({ open, onOpenChange, pending, onSubmit }: { open: boolean; onOpenChange: (v: boolean) => void; pending: boolean; onSubmit: (id: string) => void }) {
  const t = useTranslations('ticket');
  const tc = useTranslations('common');
  const [num, setNum] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            setLooking(true);
            try {
              const res = await api.tickets.list({ search: `#${num.trim()}`, pageSize: 5 });
              const orig = res.items.find((x) => String(x.number) === num.trim());
              if (!orig) setErr(t('notFound'));
              else onSubmit(orig.id);
            } catch (ex) {
              setErr(ex instanceof ApiRequestError ? ex.message : String(ex));
            } finally {
              setLooking(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('markDuplicate')}</DialogTitle>
          </DialogHeader>
          <Field label={t('duplicateOf')} htmlFor="dup" hint={t('duplicateHint')}>
            <Input id="dup" dir="ltr" inputMode="numeric" required value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} />
          </Field>
          {err ? (
            <p role="alert" className="text-sm text-destructive">
              {err}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type="submit" disabled={pending || looking || !num}>
              {looking || pending ? <Spinner /> : null}
              {tc('confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
