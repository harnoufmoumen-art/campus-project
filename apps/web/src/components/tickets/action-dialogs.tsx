'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/format';
import { Spinner } from '../common';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Field, Input, Select, Textarea } from '../ui/form';
import { useTechnicians } from './lookups';

/** Generic "enter a reason" dialog (hold, reopen, cancel…). */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  pending,
  onSubmit,
  confirmLabel,
  destructive,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  pending?: boolean;
  onSubmit: (reason: string) => void;
  confirmLabel?: ReactNode;
  destructive?: boolean;
}) {
  const t = useTranslations('common');
  const tt = useTranslations('ticket');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim()) onSubmit(reason.trim());
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <Field label={t('reason')} htmlFor="reason">
            <Textarea id="reason" required autoFocus value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} placeholder={tt('reasonPlaceholder')} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={pending || !reason.trim()}>
              {pending ? <Spinner /> : null}
              {confirmLabel ?? t('confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Pick a technician (shows current workload from the technician list). */
export function AssignDialog({
  open,
  onOpenChange,
  pending,
  onSubmit,
  title,
  workload,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pending?: boolean;
  onSubmit: (technicianId: string, note?: string) => void;
  title?: ReactNode;
  workload?: Record<string, number>;
}) {
  const t = useTranslations('tickets');
  const tc = useTranslations('common');
  const tt = useTranslations('team');
  const f = useFormat();
  const techs = useTechnicians();
  const [tech, setTech] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) {
      setTech('');
      setNote('');
    }
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (tech) onSubmit(tech, note.trim() || undefined);
          }}
        >
          <DialogHeader>
            <DialogTitle>{title ?? t('assignTo')}</DialogTitle>
          </DialogHeader>
          <Field label={t('selectTechnician')} htmlFor="tech">
            <Select id="tech" required value={tech} onChange={(e) => setTech(e.target.value)} disabled={techs.isLoading}>
              <option value="" />
              {techs.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                  {workload ? ` — ${tt('openTickets', { count: f.num(workload[u.id] ?? 0) })}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tc('reason')} htmlFor="note">
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type="submit" disabled={pending || !tech}>
              {pending ? <Spinner /> : null}
              {tc('confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
