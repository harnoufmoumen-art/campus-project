'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRightLeft, Pencil, Plus } from 'lucide-react';
import type { Language, TenantDto } from '@campus/api-client';
import { Bdi, PageHeader, QueryState, Spinner } from '@/components/common';
import { RequireRole } from '@/components/require-role';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, tenantOverride } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';

const PLANS = ['FREE', 'STANDARD', 'ENTERPRISE'];
const STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED'] as const;
const STATUS_TONE: Record<string, string> = {
  TRIAL: 'bg-status-assigned/15 text-status-assigned-fg',
  ACTIVE: 'bg-status-closed/15 text-status-closed-fg',
  PAST_DUE: 'bg-status-progress/15 text-status-progress-fg',
  CANCELLED: 'bg-status-overdue/15 text-status-overdue-fg',
};

type Draft = Partial<TenantDto> & { admin?: { email: string; fullName: string; password: string } };

export default function TenantsPage() {
  return (
    <RequireRole roles={['SUPER_ADMIN']}>
      <Tenants />
    </RequireRole>
  );
}

function Tenants() {
  const t = useTranslations('tenants');
  const tc = useTranslations('common');
  const f = useFormat();
  const list = useQuery({ queryKey: ['tenants'], queryFn: () => api.tenants.list() });
  const [edit, setEdit] = useState<Draft | null>(null);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('billingNote')}
        actions={
          <Button onClick={() => setEdit({ plan: 'STANDARD', seats: 500, defaultLanguage: 'fr', timezone: 'Africa/Algiers', admin: { email: '', fullName: '', password: '' } })}>
            <Plus aria-hidden />
            {t('newTenant')}
          </Button>
        }
      />
      <QueryState query={list} isEmpty={(d) => !d.length}>
        {(rows) => (
          <Table>
            <THead>
              <TR>
                <TH>{tc('name')}</TH>
                <TH>{t('plan')}</TH>
                <TH>{t('subscription')}</TH>
                <TH>{t('seats')}</TH>
                <TH>{t('usage')}</TH>
                <TH>{t('periodEnd')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {rows.map((tn) => {
                const used = tn.usage?.activeUsers ?? 0;
                const over = used > tn.seats;
                return (
                  <TR key={tn.id} className={cn(!tn.isActive && 'opacity-60')}>
                    <TD>
                      <p className="font-medium">
                        <Bdi>{tn.name}</Bdi>
                      </p>
                      <code dir="ltr" className="text-xs text-muted-foreground">
                        {tn.slug}
                      </code>
                    </TD>
                    <TD>{tn.plan}</TD>
                    <TD>
                      <Badge className={STATUS_TONE[tn.subscriptionStatus]}>{t(`status.${tn.subscriptionStatus}` as 'status.ACTIVE')}</Badge>
                    </TD>
                    <TD className={cn('tabular', over && 'font-semibold text-status-overdue-fg')}>
                      {f.num(used)} / {f.num(tn.seats)}
                    </TD>
                    <TD className="text-sm">
                      {t('users')}: <span className="tabular">{f.num(tn.usage?.users ?? 0)}</span> · {t('ticketsMonth')}: <span className="tabular">{f.num(tn.usage?.ticketsThisMonth ?? 0)}</span>
                    </TD>
                    <TD>{f.date(tn.currentPeriodEnd)}</TD>
                    <TD className="whitespace-nowrap text-end">
                      <Button variant="ghost" size="icon" aria-label={tc('edit')} onClick={() => setEdit(tn)}>
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          tenantOverride.set({ id: tn.id, name: tn.name });
                          window.location.assign('/');
                        }}
                      >
                        <ArrowRightLeft aria-hidden />
                        {t('switchTo')}
                      </Button>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </QueryState>
      <TenantDialog draft={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function TenantDialog({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const t = useTranslations('tenants');
  const tc = useTranslations('common');
  const tlang = useTranslations('lang');
  const qc = useQueryClient();
  const tu = useTranslations('users');
  const [d, setD] = useState<Draft>({});
  useEffect(() => {
    if (draft) setD(draft);
  }, [draft]);
  const save = useMutation({
    mutationFn: () =>
      d.id
        ? api.tenants.update(d.id, {
            name: d.name,
            plan: d.plan,
            seats: Number(d.seats),
            billingEmail: d.billingEmail || undefined,
            subscriptionStatus: d.subscriptionStatus,
            currentPeriodEnd: d.currentPeriodEnd ? new Date(d.currentPeriodEnd).toISOString() : undefined,
            isActive: d.isActive,
          })
        : api.tenants.create({
            slug: d.slug,
            name: d.name,
            plan: d.plan,
            seats: Number(d.seats),
            billingEmail: d.billingEmail || undefined,
            defaultLanguage: d.defaultLanguage,
            timezone: d.timezone,
            admin: d.admin!,
          }),
    onSuccess: () => {
      toast.success(tc('saved'));
      onClose();
      void qc.invalidateQueries({ queryKey: ['tenants'] });
    },
  });
  return (
    <Dialog open={!!draft} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{d.id ? tc('edit') : t('newTenant')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={tc('name')} htmlFor="tn-name">
              <Input id="tn-name" required value={d.name ?? ''} onChange={(e) => setD({ ...d, name: e.target.value })} />
            </Field>
            <Field label={t('slug')} htmlFor="tn-slug">
              <Input id="tn-slug" dir="ltr" required pattern="[a-z0-9-]{3,60}" disabled={!!d.id} value={d.slug ?? ''} onChange={(e) => setD({ ...d, slug: e.target.value.toLowerCase() })} />
            </Field>
            <Field label={t('plan')} htmlFor="tn-plan">
              <Select id="tn-plan" value={d.plan} onChange={(e) => setD({ ...d, plan: e.target.value })}>
                {PLANS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('seats')} htmlFor="tn-seats">
              <Input id="tn-seats" type="number" min={1} value={d.seats ?? 0} onChange={(e) => setD({ ...d, seats: Number(e.target.value) })} />
            </Field>
            <Field label={t('billingEmail')} htmlFor="tn-bill">
              <Input id="tn-bill" type="email" dir="ltr" value={d.billingEmail ?? ''} onChange={(e) => setD({ ...d, billingEmail: e.target.value })} />
            </Field>
            {d.id ? (
              <>
                <Field label={t('subscription')} htmlFor="tn-sub">
                  <Select id="tn-sub" value={d.subscriptionStatus} onChange={(e) => setD({ ...d, subscriptionStatus: e.target.value })}>
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`status.${s}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('periodEnd')} htmlFor="tn-end">
                  <Input id="tn-end" type="date" value={d.currentPeriodEnd?.slice(0, 10) ?? ''} onChange={(e) => setD({ ...d, currentPeriodEnd: e.target.value })} />
                </Field>
              </>
            ) : (
              <Field label={tc('language')} htmlFor="tn-lang">
                <Select id="tn-lang" value={d.defaultLanguage} onChange={(e) => setD({ ...d, defaultLanguage: e.target.value as Language })}>
                  {(['ar', 'fr', 'en'] as const).map((l) => (
                    <option key={l} value={l}>
                      {tlang(l)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          {!d.id && d.admin ? (
            <fieldset className="grid gap-3 rounded-md border p-3 md:grid-cols-3">
              <legend className="px-1 text-sm font-medium">{t('adminAccount')}</legend>
              <Field label={tc('name')} htmlFor="tn-a-name">
                <Input id="tn-a-name" required value={d.admin.fullName} onChange={(e) => setD({ ...d, admin: { ...d.admin!, fullName: e.target.value } })} />
              </Field>
              <Field label={tc('email')} htmlFor="tn-a-email">
                <Input id="tn-a-email" type="email" dir="ltr" required value={d.admin.email} onChange={(e) => setD({ ...d, admin: { ...d.admin!, email: e.target.value } })} />
              </Field>
              <Field label={tu('password')} htmlFor="tn-a-pw">
                <Input id="tn-a-pw" type="password" dir="ltr" required minLength={8} autoComplete="new-password" value={d.admin.password} onChange={(e) => setD({ ...d, admin: { ...d.admin!, password: e.target.value } })} />
              </Field>
            </fieldset>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Spinner /> : null}
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
