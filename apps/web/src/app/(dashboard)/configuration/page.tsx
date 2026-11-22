'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { messages, type Lang } from '@campus/i18n';
import type { CategoryDto, Language, NotificationChannel, NotificationRuleView, RecipientRole, Severity, SlaPolicyDto } from '@campus/api-client';
import { Bdi, PageHeader, QueryState, Spinner } from '@/components/common';
import { RequireRole } from '@/components/require-role';
import { SeverityBadge } from '@/components/tickets/badges';
import { useCategories } from '@/components/tickets/lookups';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { Checkbox, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/menu';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { SEVERITIES } from '@/lib/status';

export default function ConfigurationPage() {
  const t = useTranslations('config');
  return (
    <RequireRole roles={['ADMIN']}>
      <PageHeader title={t('title')} />
      <Tabs defaultValue="categories">
        <TabsList>
          <TabsTrigger value="categories">{t('categories')}</TabsTrigger>
          <TabsTrigger value="sla">{t('slaPolicies')}</TabsTrigger>
          <TabsTrigger value="rules">{t('notificationRules')}</TabsTrigger>
          <TabsTrigger value="translations">{t('translations')}</TabsTrigger>
        </TabsList>
        <TabsContent value="categories">
          <CategoriesTab />
        </TabsContent>
        <TabsContent value="sla">
          <SlaTab />
        </TabsContent>
        <TabsContent value="rules">
          <RulesTab />
        </TabsContent>
        <TabsContent value="translations">
          <TranslationsTab />
        </TabsContent>
      </Tabs>
    </RequireRole>
  );
}

// ───────────── Categories (ar / fr / en names) ─────────────

function CategoriesTab() {
  const t = useTranslations('config');
  const tc = useTranslations('common');
  const tl = useTranslations('locations');
  const tsev = useTranslations('domain.severity');
  const qc = useQueryClient();
  const cats = useCategories(true);
  const [edit, setEdit] = useState<Partial<CategoryDto> | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = { code: edit!.code, name: edit!.name, icon: edit!.icon || undefined, defaultSeverity: edit!.defaultSeverity, isActive: edit!.isActive };
      return edit!.id ? api.categories.update(edit!.id, body) : api.categories.create(body);
    },
    onSuccess: () => {
      setEdit(null);
      toast.success(tc('saved'));
      void qc.invalidateQueries({ queryKey: ['categories'] });
    },
  });
  return (
    <div className="grid gap-4">
      <Button className="w-fit" onClick={() => setEdit({ name: { ar: '', fr: '', en: '' }, defaultSeverity: 'MEDIUM', isActive: true })}>
        <Plus aria-hidden />
        {tc('create')}
      </Button>
      <QueryState query={cats} isEmpty={(d) => !d.length}>
        {(list) => (
          <Table>
            <THead>
              <TR>
                <TH>{tc('code')}</TH>
                <TH lang="ar">العربية</TH>
                <TH lang="fr">Français</TH>
                <TH lang="en">English</TH>
                <TH>{t('defaultSeverity')}</TH>
                <TH>{tc('status')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {list.map((c) => (
                <TR key={c.id}>
                  <TD>
                    <code dir="ltr">{c.code}</code>
                  </TD>
                  <TD dir="rtl" lang="ar">
                    {c.name.ar}
                  </TD>
                  <TD dir="ltr" lang="fr">
                    {c.name.fr}
                  </TD>
                  <TD dir="ltr" lang="en">
                    {c.name.en}
                  </TD>
                  <TD>
                    <SeverityBadge severity={c.defaultSeverity} />
                  </TD>
                  <TD>{c.isActive ? <Badge className="bg-status-closed/15 text-status-closed-fg">{tc('active')}</Badge> : <Badge>{tc('inactive')}</Badge>}</TD>
                  <TD className="text-end">
                    <Button variant="ghost" size="icon" aria-label={tc('edit')} onClick={() => setEdit(c)}>
                      <Pencil aria-hidden />
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </QueryState>
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)}>
        <DialogContent>
          {edit ? (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <DialogHeader>
                <DialogTitle>{edit.id ? tc('edit') : tc('create')}</DialogTitle>
              </DialogHeader>
              <Field label={tc('code')} htmlFor="c-code" hint="A–Z, 0–9, _">
                <Input id="c-code" dir="ltr" required pattern="[A-Z0-9_]{2,40}" value={edit.code ?? ''} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} />
              </Field>
              {(['ar', 'fr', 'en'] as const).map((l) => (
                <Field key={l} label={tl(l === 'ar' ? 'nameAr' : l === 'fr' ? 'nameFr' : 'nameEn')} htmlFor={`c-${l}`}>
                  <Input id={`c-${l}`} dir={l === 'ar' ? 'rtl' : 'ltr'} lang={l} required value={edit.name?.[l] ?? ''} onChange={(e) => setEdit({ ...edit, name: { ...edit.name!, [l]: e.target.value } })} />
                </Field>
              ))}
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('defaultSeverity')} htmlFor="c-sev">
                  <Select id="c-sev" value={edit.defaultSeverity} onChange={(e) => setEdit({ ...edit, defaultSeverity: e.target.value as Severity })}>
                    {SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {tsev(s)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('icon')} htmlFor="c-icon">
                  <Input id="c-icon" dir="ltr" value={edit.icon ?? ''} onChange={(e) => setEdit({ ...edit, icon: e.target.value })} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={edit.isActive ?? true} onCheckedChange={(v) => setEdit({ ...edit, isActive: v === true })} />
                {tc('active')}
              </label>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>
                  {tc('cancel')}
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? <Spinner /> : null}
                  {tc('save')}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ───────────── SLA policies ─────────────

function SlaTab() {
  const t = useTranslations('config');
  const tc = useTranslations('common');
  const tsev = useTranslations('domain.severity');
  const f = useFormat();
  const qc = useQueryClient();
  const cats = useCategories();
  const list = useQuery({ queryKey: ['sla-policies'], queryFn: () => api.slaPolicies.list() });
  const [edit, setEdit] = useState<Partial<SlaPolicyDto> | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['sla-policies'] });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: edit!.name!,
        severity: edit!.severity!,
        categoryId: edit!.categoryId || undefined,
        responseMinutes: Number(edit!.responseMinutes),
        resolutionMinutes: Number(edit!.resolutionMinutes),
        isActive: edit!.isActive ?? true,
      };
      return edit!.id ? api.slaPolicies.update(edit!.id, body) : api.slaPolicies.create(body as Omit<SlaPolicyDto, 'id' | 'isActive'>);
    },
    onSuccess: () => {
      setEdit(null);
      toast.success(tc('saved'));
      void refresh();
    },
  });
  const del = useMutation({ mutationFn: (id: string) => api.slaPolicies.remove(id), onSuccess: () => void refresh() });

  return (
    <div className="grid gap-4">
      <Button className="w-fit" onClick={() => setEdit({ severity: 'MEDIUM', responseMinutes: 120, resolutionMinutes: 1440, isActive: true })}>
        <Plus aria-hidden />
        {tc('create')}
      </Button>
      <QueryState query={list} isEmpty={(d) => !d.length}>
        {(rows) => (
          <Table>
            <THead>
              <TR>
                <TH>{tc('name')}</TH>
                <TH>{tc('severity')}</TH>
                <TH>{tc('category')}</TH>
                <TH>{t('responseTime')}</TH>
                <TH>{t('resolutionTime')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {rows.map((p) => (
                <TR key={p.id}>
                  <TD>
                    <Bdi>{p.name}</Bdi>
                  </TD>
                  <TD>
                    <SeverityBadge severity={p.severity} />
                  </TD>
                  <TD>{p.category ? <Bdi>{f.tr(p.category.name)}</Bdi> : <span className="text-muted-foreground">{t('allCategories')}</span>}</TD>
                  <TD className="tabular">{f.minutes(p.responseMinutes)}</TD>
                  <TD className="tabular">{f.minutes(p.resolutionMinutes)}</TD>
                  <TD className="whitespace-nowrap text-end">
                    <Button variant="ghost" size="icon" aria-label={tc('edit')} onClick={() => setEdit(p)}>
                      <Pencil aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={tc('delete')} onClick={() => del.mutate(p.id)}>
                      <Trash2 aria-hidden />
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </QueryState>
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)}>
        <DialogContent>
          {edit ? (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <DialogHeader>
                <DialogTitle>{t('slaPolicies')}</DialogTitle>
              </DialogHeader>
              <Field label={tc('name')} htmlFor="s-name">
                <Input id="s-name" required value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={tc('severity')} htmlFor="s-sev">
                  <Select id="s-sev" value={edit.severity} onChange={(e) => setEdit({ ...edit, severity: e.target.value as Severity })}>
                    {SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {tsev(s)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={tc('category')} htmlFor="s-cat">
                  <Select id="s-cat" value={edit.categoryId ?? ''} onChange={(e) => setEdit({ ...edit, categoryId: e.target.value || null })}>
                    <option value="">{t('allCategories')}</option>
                    {cats.data?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {f.tr(c.name)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('responseTime')} htmlFor="s-resp">
                  <Input id="s-resp" type="number" min={1} required value={edit.responseMinutes ?? ''} onChange={(e) => setEdit({ ...edit, responseMinutes: Number(e.target.value) })} />
                </Field>
                <Field label={t('resolutionTime')} htmlFor="s-res">
                  <Input id="s-res" type="number" min={1} required value={edit.resolutionMinutes ?? ''} onChange={(e) => setEdit({ ...edit, resolutionMinutes: Number(e.target.value) })} />
                </Field>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>
                  {tc('cancel')}
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {tc('save')}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ───────────── Notification rules ─────────────

const CHANNELS: NotificationChannel[] = ['PUSH', 'EMAIL', 'IN_APP', 'SMS'];
const RECIPIENTS: RecipientRole[] = ['REPORTER', 'ASSIGNEE', 'SUPERVISORS', 'ADMINS'];

function RulesTab() {
  const t = useTranslations('config');
  const tc = useTranslations('common');
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ['notification-rules'], queryFn: () => api.notificationRules.list() });
  const [draft, setDraft] = useState<Record<string, NotificationRuleView>>({});
  const refresh = () => qc.invalidateQueries({ queryKey: ['notification-rules'] });
  const save = useMutation({
    mutationFn: (r: NotificationRuleView) => api.notificationRules.upsert(r.event, { channels: r.channels, recipients: r.recipients, enabled: r.enabled }),
    onSuccess: (_d, r) => {
      setDraft(({ [r.event]: _, ...rest }) => rest);
      toast.success(tc('saved'));
      void refresh();
    },
  });
  const reset = useMutation({ mutationFn: (event: string) => api.notificationRules.reset(event), onSuccess: () => void refresh() });
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <QueryState query={rules} isEmpty={(d) => !d.length}>
      {(list) => (
        <Table>
          <THead>
            <TR>
              <TH>{t('event')}</TH>
              <TH>{t('channels')}</TH>
              <TH>{t('recipients')}</TH>
              <TH>{tc('enabled')}</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {list.map((orig) => {
              const r = draft[orig.event] ?? orig;
              const set = (patch: Partial<NotificationRuleView>) => setDraft((d) => ({ ...d, [orig.event]: { ...r, ...patch } }));
              return (
                <TR key={orig.event}>
                  <TD className="font-medium">
                    {t(`events.${orig.event}` as 'events.TICKET_CREATED')}
                    <span className="ms-2 text-xs text-muted-foreground">{orig.isDefault ? t('isDefault') : t('custom')}</span>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-3">
                      {CHANNELS.map((c) => (
                        <label key={c} className="flex items-center gap-1.5 text-sm">
                          <Checkbox checked={r.channels.includes(c)} onCheckedChange={() => set({ channels: toggle(r.channels, c) })} />
                          {t(`channel.${c}` as 'channel.PUSH')}
                        </label>
                      ))}
                    </div>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-3">
                      {RECIPIENTS.map((c) => (
                        <label key={c} className="flex items-center gap-1.5 text-sm">
                          <Checkbox checked={r.recipients.includes(c)} onCheckedChange={() => set({ recipients: toggle(r.recipients, c) })} />
                          {t(`recipient.${c}` as 'recipient.REPORTER')}
                        </label>
                      ))}
                    </div>
                  </TD>
                  <TD>
                    <Checkbox aria-label={tc('enabled')} checked={r.enabled} onCheckedChange={(v) => set({ enabled: v === true })} />
                  </TD>
                  <TD className="whitespace-nowrap text-end">
                    <Button size="sm" disabled={!draft[orig.event] || save.isPending} onClick={() => save.mutate(r)}>
                      {tc('save')}
                    </Button>
                    {!orig.isDefault ? (
                      <Button size="sm" variant="ghost" onClick={() => reset.mutate(orig.event)} title={t('resetDefault')}>
                        <RotateCcw aria-hidden />
                        <span className="sr-only">{t('resetDefault')}</span>
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </QueryState>
  );
}

// ───────────── Translations editor ─────────────

/** Flatten nested messages to dotted keys. Only API-side domain strings are tenant-overridable. */
function flatten(o: Record<string, unknown>, prefix = ''): [string, string][] {
  return Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? flatten(v as Record<string, unknown>, `${prefix}${k}.`) : [[`${prefix}${k}`, String(v)] as [string, string]]));
}

function TranslationsTab() {
  const t = useTranslations('config');
  const tc = useTranslations('common');
  const tlang = useTranslations('lang');
  const qc = useQueryClient();
  const [lang, setLang] = useState<Lang>('ar');
  const [filter, setFilter] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const overrides = useQuery({ queryKey: ['translations', lang], queryFn: () => api.translations.list(lang as Language) });
  const defaults = useMemo(() => flatten(messages[lang] as unknown as Record<string, unknown>), [lang]);
  const byKey = new Map(overrides.data?.map((o) => [o.key, o]));
  const rows = defaults.filter(([k, v]) => !filter || k.toLowerCase().includes(filter.toLowerCase()) || v.toLowerCase().includes(filter.toLowerCase()));

  const save = useMutation({
    mutationFn: (key: string) => api.translations.upsert({ language: lang as Language, key, value: edits[key] }),
    onSuccess: (_d, key) => {
      setEdits(({ [key]: _, ...rest }) => rest);
      toast.success(t('overrideSaved'));
      void qc.invalidateQueries({ queryKey: ['translations'] });
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.translations.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['translations'] }) });
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={tc('language')} htmlFor="tr-lang">
          <Select id="tr-lang" className="w-40" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {(['ar', 'fr', 'en'] as const).map((l) => (
              <option key={l} value={l}>
                {tlang(l)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tc('search')} htmlFor="tr-filter">
          <Input id="tr-filter" className="w-72" placeholder={t('filterKeys')} value={filter} onChange={(e) => setFilter(e.target.value)} />
        </Field>
      </div>
      <QueryState query={overrides}>
        {() => (
          <Table>
            <THead>
              <TR>
                <TH className="w-64">{t('key')}</TH>
                <TH>{t('defaultText')}</TH>
                <TH>{t('override')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {rows.slice(0, 300).map(([key, def]) => {
                const ov = byKey.get(key);
                const value = edits[key] ?? ov?.value ?? '';
                return (
                  <TR key={key}>
                    <TD>
                      <code dir="ltr" className="text-xs">
                        {key}
                      </code>
                    </TD>
                    <TD dir={dir} lang={lang} className="text-sm text-muted-foreground">
                      {def}
                    </TD>
                    <TD>
                      <Input dir={dir} lang={lang} value={value} placeholder={def} onChange={(e) => setEdits((s) => ({ ...s, [key]: e.target.value }))} aria-label={`${t('override')} ${key}`} />
                    </TD>
                    <TD className="whitespace-nowrap text-end">
                      <Button size="sm" disabled={edits[key] === undefined || !edits[key].trim() || save.isPending} onClick={() => save.mutate(key)}>
                        {tc('save')}
                      </Button>
                      {ov ? (
                        <Button size="icon" variant="ghost" aria-label={t('resetDefault')} onClick={() => remove.mutate(ov.id)}>
                          <RotateCcw aria-hidden />
                        </Button>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </QueryState>
    </div>
  );
}
