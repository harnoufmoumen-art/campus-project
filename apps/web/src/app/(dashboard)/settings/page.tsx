'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { CalendarPreference, DigitStyle, Language } from '@campus/api-client';
import { PageHeader, QueryState, Spinner } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/form';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { setLocaleCookie } from '@/lib/locale';

export default function SettingsPage() {
  const t = useTranslations('settings');
  const { hasRole } = useAuth();
  return (
    <>
      <PageHeader title={t('title')} />
      <div className="grid max-w-5xl gap-6 xl:grid-cols-2">
        {hasRole('ADMIN') ? <InstitutionCard /> : null}
        <ProfileCard />
      </div>
    </>
  );
}

function InstitutionCard() {
  const t = useTranslations('settings');
  const tc = useTranslations('common');
  const tlang = useTranslations('lang');
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.settings.get() });
  const [form, setForm] = useState({ autoCloseHours: 48, slaWarningPct: 75, defaultLanguage: 'fr' as Language, timezone: 'Africa/Algiers' });
  useEffect(() => {
    if (settings.data)
      setForm({
        autoCloseHours: settings.data.settings?.autoCloseHours ?? 48,
        slaWarningPct: settings.data.settings?.slaWarningPct ?? 75,
        defaultLanguage: settings.data.defaultLanguage,
        timezone: settings.data.timezone,
      });
  }, [settings.data]);
  const save = useMutation({
    mutationFn: () => api.settings.update(form),
    onSuccess: () => {
      toast.success(tc('saved'));
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
  });
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [form.timezone];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('institution')}</CardTitle>
      </CardHeader>
      <CardContent>
        <QueryState query={settings}>
          {(s) => (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <p className="text-sm font-medium">{s.name}</p>
              <Field label={t('autoCloseHours')} htmlFor="st-ac" hint={t('autoCloseHint')}>
                <Input id="st-ac" type="number" min={0} max={720} value={form.autoCloseHours} onChange={(e) => setForm({ ...form, autoCloseHours: Number(e.target.value) })} />
              </Field>
              <Field label={t('slaWarningPct')} htmlFor="st-sla">
                <Input id="st-sla" type="number" min={10} max={99} value={form.slaWarningPct} onChange={(e) => setForm({ ...form, slaWarningPct: Number(e.target.value) })} />
              </Field>
              <Field label={t('defaultLanguage')} htmlFor="st-lang">
                <Select id="st-lang" value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value as Language })}>
                  {(['ar', 'fr', 'en'] as const).map((l) => (
                    <option key={l} value={l}>
                      {tlang(l)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('timezone')} htmlFor="st-tz">
                <Select id="st-tz" dir="ltr" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" className="w-fit" disabled={save.isPending}>
                {save.isPending ? <Spinner /> : null}
                {tc('save')}
              </Button>
            </form>
          )}
        </QueryState>
      </CardContent>
    </Card>
  );
}

function ProfileCard() {
  const t = useTranslations('settings');
  const tu = useTranslations('users');
  const tc = useTranslations('common');
  const tlang = useTranslations('lang');
  const f = useFormat();
  const router = useRouter();
  const { user, refetch } = useAuth();
  const [form, setForm] = useState({
    preferredLanguage: user?.preferredLanguage ?? 'fr',
    digitStyle: user?.digitStyle ?? 'LATN',
    calendarPreference: user?.calendarPreference ?? 'GREGORIAN',
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  const save = useMutation({
    mutationFn: () => api.users.updateMe({ ...form, ...(pw.newPassword ? pw : {}) }),
    onSuccess: (u) => {
      toast.success(tc('saved'));
      setPw({ currentPassword: '', newPassword: '' });
      refetch();
      // Apply the new UI language immediately (RTL ↔ LTR switch happens on refresh).
      setLocaleCookie(u.preferredLanguage);
      router.refresh();
    },
  });

  return (
    <Card id="profile">
      <CardHeader>
        <CardTitle>{t('myProfile')}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Field label={tu('preferredLanguage')} htmlFor="me-lang">
            <Select id="me-lang" value={form.preferredLanguage} onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value as Language })}>
              {(['ar', 'fr', 'en'] as const).map((l) => (
                <option key={l} value={l}>
                  {tlang(l)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tu('digitStyle')} htmlFor="me-digits" hint={f.num(1234567.5)}>
            <Select id="me-digits" value={form.digitStyle} onChange={(e) => setForm({ ...form, digitStyle: e.target.value as DigitStyle })}>
              <option value="LATN">{tu('digits.LATN')}</option>
              <option value="ARAB">{tu('digits.ARAB')}</option>
            </Select>
          </Field>
          <Field label={tu('calendar')} htmlFor="me-cal" hint={f.date(new Date())}>
            <Select id="me-cal" value={form.calendarPreference} onChange={(e) => setForm({ ...form, calendarPreference: e.target.value as CalendarPreference })}>
              <option value="GREGORIAN">{tu('calendars.GREGORIAN')}</option>
              <option value="HIJRI">{tu('calendars.HIJRI')}</option>
            </Select>
          </Field>
          <fieldset className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">{t('changePassword')}</legend>
            <Field label={t('currentPassword')} htmlFor="me-cur">
              <Input id="me-cur" type="password" dir="ltr" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            </Field>
            <Field label={t('newPassword')} htmlFor="me-new">
              <Input id="me-new" type="password" dir="ltr" autoComplete="new-password" minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            </Field>
          </fieldset>
          <Button type="submit" className="w-fit" disabled={save.isPending}>
            {save.isPending ? <Spinner /> : null}
            {tc('save')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
