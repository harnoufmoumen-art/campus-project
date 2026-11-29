'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Pencil, UserPlus, UserX } from 'lucide-react';
import type { CalendarPreference, CreateUserRequest, DigitStyle, Language, Role } from '@campus/api-client';
import { Bdi, PageHeader, QueryState, Spinner } from '@/components/common';
import { RequireRole } from '@/components/require-role';
import { useBuildings, useCampuses, useTeams } from '@/components/tickets/lookups';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';

const ROLES: Role[] = ['REPORTER', 'TECHNICIAN', 'SUPERVISOR', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'];
type Draft = Partial<CreateUserRequest> & { id?: string; isActive?: boolean };

export default function UsersPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <Users />
    </RequireRole>
  );
}

function Users() {
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const tr = useTranslations('domain.role');
  const tlang = useTranslations('lang');
  const f = useFormat();
  const qc = useQueryClient();
  const [role, setRole] = useState<Role | ''>('');
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<Draft | null>(null);
  const list = useQuery({ queryKey: ['users', { role, search }], queryFn: () => api.users.list({ role: role || undefined, search: search || undefined }) });
  const deactivate = useMutation({
    mutationFn: (id: string) => api.users.remove(id),
    onSuccess: () => {
      toast.success(tc('saved'));
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
  });

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <Button onClick={() => setEdit({ role: 'REPORTER', preferredLanguage: 'fr', digitStyle: 'LATN', calendarPreference: 'GREGORIAN' })}>
            <UserPlus aria-hidden />
            {t('newUser')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input className="w-72" placeholder={tc('search')} aria-label={tc('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select className="w-48" aria-label={tc('role')} value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="">{t('filterRole')}</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {tr(r)}
            </option>
          ))}
        </Select>
      </div>
      <QueryState query={list} isEmpty={(d) => !d.items.length}>
        {(d) => (
          <Table>
            <THead>
              <TR>
                <TH>{tc('name')}</TH>
                <TH>{tc('email')}</TH>
                <TH>{tc('role')}</TH>
                <TH>{t('preferredLanguage')}</TH>
                <TH>{tc('status')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {d.items.map((u) => (
                <TR key={u.id}>
                  <TD className="font-medium">
                    <Bdi>{u.fullName}</Bdi>
                  </TD>
                  <TD dir="ltr" className="text-start">
                    {u.email}
                  </TD>
                  <TD>{tr(u.role)}</TD>
                  <TD>{tlang(u.preferredLanguage)}</TD>
                  <TD>{u.isActive ? <Badge className="bg-status-closed/15 text-status-closed-fg">{tc('active')}</Badge> : <Badge>{tc('inactive')}</Badge>}</TD>
                  <TD className="whitespace-nowrap text-end">
                    <Button variant="ghost" size="icon" aria-label={tc('edit')} onClick={() => setEdit({
                        ...u,
                        id: u.id,
                        phone: u.phone ?? undefined,
                        teamId: u.teamId ?? undefined,
                        campusId: u.campusId ?? undefined,
                        primaryBuildingId: u.primaryBuildingId ?? undefined,
                      })}>
                      <Pencil aria-hidden />
                    </Button>
                    {u.isActive ? (
                      <Button variant="ghost" size="icon" aria-label={t('deactivate')} onClick={() => deactivate.mutate(u.id)}>
                        <UserX aria-hidden />
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </QueryState>
      <UserDialog draft={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function UserDialog({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const tr = useTranslations('domain.role');
  const tlang = useTranslations('lang');
  const f = useFormat();
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const teams = useTeams();
  const campuses = useCampuses();
  const buildings = useBuildings();
  const [d, setD] = useState<Draft>({});
  useEffect(() => {
    if (draft) setD(draft);
  }, [draft]);

  const save = useMutation({
    mutationFn: () => {
      const body = {
        fullName: d.fullName,
        phone: d.phone || undefined,
        role: d.role,
        preferredLanguage: d.preferredLanguage,
        digitStyle: d.digitStyle,
        calendarPreference: d.calendarPreference,
        teamId: d.teamId || undefined,
        campusId: d.campusId || undefined,
        primaryBuildingId: d.primaryBuildingId || undefined,
        ...(d.password ? { password: d.password } : {}),
      };
      return d.id ? api.users.update(d.id, body) : api.users.create({ ...body, email: d.email!, password: d.password! } as CreateUserRequest);
    },
    onSuccess: () => {
      toast.success(tc('saved'));
      onClose();
      void qc.invalidateQueries({ queryKey: ['users'] });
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
            <DialogTitle>{d.id ? tc('edit') : t('newUser')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={tc('name')} htmlFor="u-name">
              <Input id="u-name" required value={d.fullName ?? ''} onChange={(e) => setD({ ...d, fullName: e.target.value })} />
            </Field>
            <Field label={tc('email')} htmlFor="u-email">
              <Input id="u-email" type="email" dir="ltr" required disabled={!!d.id} value={d.email ?? ''} onChange={(e) => setD({ ...d, email: e.target.value })} />
            </Field>
            <Field label={t('password')} htmlFor="u-pw" hint={t('passwordHint')}>
              <Input id="u-pw" type="password" dir="ltr" minLength={8} required={!d.id} value={d.password ?? ''} onChange={(e) => setD({ ...d, password: e.target.value })} autoComplete="new-password" />
            </Field>
            <Field label={tc('phone')} htmlFor="u-phone">
              <Input id="u-phone" type="tel" dir="ltr" value={d.phone ?? ''} onChange={(e) => setD({ ...d, phone: e.target.value })} />
            </Field>
            <Field label={tc('role')} htmlFor="u-role">
              <Select id="u-role" value={d.role} onChange={(e) => setD({ ...d, role: e.target.value as Role })}>
                {ROLES.filter((r) => r !== 'SUPER_ADMIN' || hasRole('SUPER_ADMIN')).map((r) => (
                  <option key={r} value={r}>
                    {tr(r)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('preferredLanguage')} htmlFor="u-lang">
              <Select id="u-lang" value={d.preferredLanguage} onChange={(e) => setD({ ...d, preferredLanguage: e.target.value as Language })}>
                {(['ar', 'fr', 'en'] as const).map((l) => (
                  <option key={l} value={l}>
                    {tlang(l)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('digitStyle')} htmlFor="u-digits">
              <Select id="u-digits" value={d.digitStyle} onChange={(e) => setD({ ...d, digitStyle: e.target.value as DigitStyle })}>
                <option value="LATN">{t('digits.LATN')}</option>
                <option value="ARAB">{t('digits.ARAB')}</option>
              </Select>
            </Field>
            <Field label={t('calendar')} htmlFor="u-cal">
              <Select id="u-cal" value={d.calendarPreference} onChange={(e) => setD({ ...d, calendarPreference: e.target.value as CalendarPreference })}>
                <option value="GREGORIAN">{t('calendars.GREGORIAN')}</option>
                <option value="HIJRI">{t('calendars.HIJRI')}</option>
              </Select>
            </Field>
            <Field label={t('team')} htmlFor="u-team">
              <Select id="u-team" value={d.teamId ?? ''} onChange={(e) => setD({ ...d, teamId: e.target.value })}>
                <option value="">{tc('none')}</option>
                {teams.data?.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('homeCampus')} htmlFor="u-campus">
              <Select id="u-campus" value={d.campusId ?? ''} onChange={(e) => setD({ ...d, campusId: e.target.value })}>
                <option value="">{tc('all')}</option>
                {campuses.data?.map((x) => (
                  <option key={x.id} value={x.id}>
                    {f.tr(x.name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('primaryBuilding')} htmlFor="u-bldg">
              <Select id="u-bldg" value={d.primaryBuildingId ?? ''} onChange={(e) => setD({ ...d, primaryBuildingId: e.target.value })}>
                <option value="">{tc('none')}</option>
                {buildings.data?.map((x) => (
                  <option key={x.id} value={x.id}>
                    {f.tr(x.name)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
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

