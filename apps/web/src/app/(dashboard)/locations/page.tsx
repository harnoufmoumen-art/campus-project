'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Box, Building2, ChevronDown, DoorOpen, Layers, Plus, Printer, QrCode, RefreshCw, School } from 'lucide-react';
import type { TranslatableText } from '@campus/api-client';
import { Bdi, ChevronForward, ErrorState, PageHeader, QueryState, Spinner } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/form';
import { Checkbox } from '@/components/ui/menu';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { cn, printBlob } from '@/lib/utils';

type Kind = 'campus' | 'building' | 'floor' | 'room' | 'asset';
interface Node {
  kind: Kind;
  id: string;
  code?: string;
  name: TranslatableText;
  level?: number;
  qrCode?: string;
  type?: string | null;
  serialNumber?: string | null;
  parentId?: string;
}
const CHILD: Record<Kind, Kind | null> = { campus: 'building', building: 'floor', floor: 'room', room: 'asset', asset: null };
const ICON = { campus: School, building: Building2, floor: Layers, room: DoorOpen, asset: Box };

async function loadChildren(kind: Kind, id: string): Promise<Node[]> {
  switch (kind) {
    case 'campus':
      return (await api.buildings.list({ campusId: id })).items.map((b) => ({ kind: 'building', ...b, parentId: id }));
    case 'building':
      return (await api.floors.list({ buildingId: id })).items.map((f) => ({ kind: 'floor', ...f, parentId: id }));
    case 'floor':
      return (await api.rooms.list({ floorId: id })).items.map((r) => ({ kind: 'room', ...r, parentId: id }));
    case 'room':
      return (await api.assets.list({ roomId: id })).items.map((a) => ({ kind: 'asset', ...a, parentId: id }));
    default:
      return [];
  }
}

interface TreeState {
  selected: Node | null;
  select: (n: Node) => void;
  checkedRooms: Set<string>;
  toggleRoom: (id: string) => void;
}
const TreeCtx = createContext<TreeState>(null as unknown as TreeState);

export default function LocationsPage() {
  const t = useTranslations('locations');
  const f = useFormat();
  const [selected, setSelected] = useState<Node | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [secondary, setSecondary] = useState<'fr' | 'en'>('fr');
  const campuses = useQuery({ queryKey: ['locations', 'campus'], queryFn: () => api.campuses.list() });
  const printSelected = useMutation({ mutationFn: async () => printBlob(await api.rooms.labelsPdf([...checked], secondary)) });

  return (
    <TreeCtx.Provider
      value={{
        selected,
        select: setSelected,
        checkedRooms: checked,
        toggleRoom: (id) =>
          setChecked((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
          }),
      }}
    >
      <PageHeader
        title={t('title')}
        actions={
          <>
            <Field label={t('labelLanguage')} htmlFor="lbl-lang" className="w-56">
              <Select id="lbl-lang" value={secondary} onChange={(e) => setSecondary(e.target.value as 'fr' | 'en')}>
                <option value="fr">العربية + Français</option>
                <option value="en">العربية + English</option>
              </Select>
            </Field>
            <Button className="self-end" disabled={!checked.size || printSelected.isPending} onClick={() => printSelected.mutate()}>
              {printSelected.isPending ? <Spinner /> : <Printer aria-hidden />}
              {t('printSelected')} <span className="tabular">({f.num(checked.size)})</span>
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{t('tree')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={campuses} isEmpty={(d) => !d.items.length}>
              {(d) => (
                <ul role="tree" aria-label={t('tree')} className="text-sm">
                  {d.items.map((c) => (
                    <TreeItem key={c.id} node={{ kind: 'campus', ...c }} depth={0} />
                  ))}
                </ul>
              )}
            </QueryState>
            <NewChildForm parent={null} />
          </CardContent>
        </Card>
        <DetailsPanel secondary={secondary} />
      </div>
    </TreeCtx.Provider>
  );
}

function TreeItem({ node, depth }: { node: Node; depth: number }) {
  const f = useFormat();
  const { selected, select, checkedRooms, toggleRoom } = useContext(TreeCtx);
  const [open, setOpen] = useState(depth === 0);
  const childKind = CHILD[node.kind];
  const children = useQuery({ queryKey: ['locations', node.kind, node.id], queryFn: () => loadChildren(node.kind, node.id), enabled: open && !!childKind });
  const Icon = ICON[node.kind];
  const isSel = selected?.kind === node.kind && selected.id === node.id;
  const label = node.kind === 'room' || node.kind === 'asset' ? `${node.code} · ${f.tr(node.name)}` : f.tr(node.name);

  return (
    <li role="treeitem" aria-expanded={childKind ? open : undefined} aria-selected={isSel}>
      {/* Indentation uses padding-inline-start so nesting runs right-to-left in Arabic */}
      <div className={cn('flex items-center gap-1 rounded-md py-1 pe-2 hover:bg-accent', isSel && 'bg-accent')} style={{ paddingInlineStart: depth * 16 + 4 }}>
        {childKind ? (
          <button type="button" onClick={() => setOpen(!open)} className="rounded p-0.5 hover:bg-muted" aria-label={label}>
            {open ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronForward className="h-4 w-4" />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        {node.kind === 'room' ? <Checkbox checked={checkedRooms.has(node.id)} onCheckedChange={() => toggleRoom(node.id)} aria-label={label} /> : null}
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={() => select(node)}>
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <Bdi className="truncate">{label}</Bdi>
        </button>
      </div>
      {open && childKind ? (
        children.isLoading ? (
          <div style={{ paddingInlineStart: (depth + 1) * 16 + 24 }}>
            <Spinner />
          </div>
        ) : children.isError ? (
          <ErrorState error={children.error} onRetry={() => children.refetch()} className="my-1 p-3" />
        ) : (
          <ul role="group">
            {children.data?.map((c) => (
              <TreeItem key={c.id} node={c} depth={depth + 1} />
            ))}
          </ul>
        )
      ) : null}
    </li>
  );
}

function DetailsPanel({ secondary }: { secondary: 'fr' | 'en' }) {
  const t = useTranslations('locations');
  const tc = useTranslations('common');
  const { selected, select } = useContext(TreeCtx);
  const qc = useQueryClient();
  const [form, setForm] = useState<Node | null>(selected);
  useEffect(() => setForm(selected), [selected]);

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const body = { code: form.code, name: form.name };
      switch (form.kind) {
        case 'campus':
          return api.campuses.update(form.id, body);
        case 'building':
          return api.buildings.update(form.id, body);
        case 'floor':
          return api.floors.update(form.id, { name: form.name, level: form.level });
        case 'room':
          return api.rooms.update(form.id, body);
        case 'asset':
          return api.assets.update(form.id, { ...body, type: form.type, serialNumber: form.serialNumber });
      }
    },
    onSuccess: () => {
      toast.success(tc('saved'));
      void qc.invalidateQueries({ queryKey: ['locations'] });
    },
  });
  const label = useMutation({ mutationFn: async (id: string) => printBlob(await api.rooms.labelPdf(id, secondary)) });
  const buildingLabels = useMutation({ mutationFn: async (id: string) => printBlob(await api.buildings.labelsPdf(id, secondary)) });
  const regen = useMutation({
    mutationFn: (id: string) => api.rooms.regenerateQr(id),
    onSuccess: (r) => {
      select({ ...selected!, qrCode: r.qrCode });
      void qc.invalidateQueries({ queryKey: ['locations'] });
    },
  });

  if (!form) return <Card className="flex items-center justify-center p-10 text-sm text-muted-foreground">{t('selectNode')}</Card>;
  const setName = (l: keyof TranslatableText, v: string) => setForm({ ...form, name: { ...form.name, [l]: v } });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('details')}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-6">
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {form.kind === 'floor' ? (
            <Field label={t('levelLabel')} htmlFor="loc-level">
              <Input id="loc-level" type="number" value={form.level ?? 0} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })} />
            </Field>
          ) : (
            <Field label={tc('code')} htmlFor="loc-code">
              <Input id="loc-code" dir="ltr" value={form.code ?? ''} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </Field>
          )}
          <div className="hidden md:block" />
          <Field label={t('nameAr')} htmlFor="loc-ar">
            <Input id="loc-ar" dir="rtl" lang="ar" value={form.name.ar} onChange={(e) => setName('ar', e.target.value)} required />
          </Field>
          <Field label={t('nameFr')} htmlFor="loc-fr">
            <Input id="loc-fr" dir="ltr" lang="fr" value={form.name.fr} onChange={(e) => setName('fr', e.target.value)} required />
          </Field>
          <Field label={t('nameEn')} htmlFor="loc-en">
            <Input id="loc-en" dir="ltr" lang="en" value={form.name.en} onChange={(e) => setName('en', e.target.value)} required />
          </Field>
          {form.kind === 'asset' ? (
            <>
              <Field label={t('assetType')} htmlFor="loc-type">
                <Input id="loc-type" value={form.type ?? ''} onChange={(e) => setForm({ ...form, type: e.target.value })} />
              </Field>
              <Field label={t('serial')} htmlFor="loc-serial">
                <Input id="loc-serial" dir="ltr" value={form.serialNumber ?? ''} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
              </Field>
            </>
          ) : null}
          <div className="md:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Spinner /> : null}
              {tc('save')}
            </Button>
          </div>
        </form>

        {form.kind === 'room' ? (
          <section className="grid gap-3 rounded-lg border p-4">
            <h3 className="flex items-center gap-2 font-medium">
              <QrCode className="h-4 w-4" aria-hidden />
              {t('qrCode')}
            </h3>
            {/* QR payloads and codes are never mirrored */}
            <code dir="ltr" className="w-fit rounded bg-muted px-2 py-1 text-sm">
              {form.qrCode}
            </code>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => label.mutate(form.id)} disabled={label.isPending}>
                {label.isPending ? <Spinner /> : <Printer aria-hidden />}
                {t('printLabel')}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  if (window.confirm(t('regenerateConfirm'))) regen.mutate(form.id);
                }}
              >
                <RefreshCw aria-hidden />
                {t('regenerateQr')}
              </Button>
            </div>
          </section>
        ) : null}
        {form.kind === 'building' ? (
          <Button variant="outline" className="w-fit" onClick={() => buildingLabels.mutate(form.id)} disabled={buildingLabels.isPending}>
            {buildingLabels.isPending ? <Spinner /> : <Printer aria-hidden />}
            {t('printBuilding')}
          </Button>
        ) : null}

        <NewChildForm parent={form} />
      </CardContent>
    </Card>
  );
}

/** Create a child of the selected node (or a campus when parent is null). */
function NewChildForm({ parent }: { parent: Node | null }) {
  const t = useTranslations('locations');
  const tc = useTranslations('common');
  const qc = useQueryClient();
  const kind: Kind | null = parent ? CHILD[parent.kind] : 'campus';
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [level, setLevel] = useState(0);
  const [name, setName] = useState<TranslatableText>({ ar: '', fr: '', en: '' });
  const create = useMutation({
    mutationFn: async () => {
      switch (kind) {
        case 'campus':
          return api.campuses.create({ code, name });
        case 'building':
          return api.buildings.create({ campusId: parent!.id, code, name });
        case 'floor':
          return api.floors.create({ buildingId: parent!.id, level, name });
        case 'room':
          return api.rooms.create({ floorId: parent!.id, code, name });
        case 'asset':
          return api.assets.create({ roomId: parent!.id, code, name });
      }
    },
    onSuccess: () => {
      toast.success(tc('saved'));
      setOpen(false);
      setCode('');
      setName({ ar: '', fr: '', en: '' });
      void qc.invalidateQueries({ queryKey: ['locations'] });
    },
  });
  if (!kind) return null;
  const title = t(`new${kind.charAt(0).toUpperCase()}${kind.slice(1)}` as 'newCampus');
  if (!open)
    return (
      <Button variant="outline" size="sm" className="mt-4 w-fit" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        {title}
      </Button>
    );
  return (
    <form
      className="mt-4 grid gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <h3 className="font-medium">{title}</h3>
      {kind === 'floor' ? (
        <Field label={t('levelLabel')} htmlFor="nc-level">
          <Input id="nc-level" type="number" value={level} onChange={(e) => setLevel(Number(e.target.value))} />
        </Field>
      ) : (
        <Field label={tc('code')} htmlFor="nc-code">
          <Input id="nc-code" dir="ltr" required pattern="[A-Za-z0-9_\-.]{1,40}" value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
      )}
      {(['ar', 'fr', 'en'] as const).map((l) => (
        <Field key={l} label={t(l === 'ar' ? 'nameAr' : l === 'fr' ? 'nameFr' : 'nameEn')} htmlFor={`nc-${l}`}>
          <Input id={`nc-${l}`} dir={l === 'ar' ? 'rtl' : 'ltr'} lang={l} required value={name[l]} onChange={(e) => setName({ ...name, [l]: e.target.value })} />
        </Field>
      ))}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={create.isPending}>
          {tc('create')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {tc('cancel')}
        </Button>
      </div>
    </form>
  );
}

