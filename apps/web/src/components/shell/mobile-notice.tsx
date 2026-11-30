'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Camera, Smartphone } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { Bdi, ErrorState, Spinner } from '../common';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Field, Input, Select, Textarea } from '../ui/form';
import { LanguageSwitcher } from './topbar';

/**
 * Shown on phones (< 640 px) and to non-staff users: points to the mobile app and
 * offers a minimal report form (title, category, room, one photo) using the same API.
 */
export function MobileNotice({ reason }: { reason?: string }) {
  const t = useTranslations('mobile');
  const { user, logout } = useAuth();
  const tc = useTranslations('common');
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <Smartphone className="h-6 w-6 text-primary" aria-hidden />
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          {user ? (
            <Button variant="ghost" size="sm" onClick={() => void logout()}>
              {tc('logout')}
            </Button>
          ) : null}
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm text-muted-foreground">
          <p>{t('body')}</p>
          {reason ? <p>{reason}</p> : null}
        </CardContent>
      </Card>
      {user ? <QuickReport /> : null}
    </div>
  );
}

/** Report form (title, category, room, one photo). Also used by staff on desktop via "New report". */
export function QuickReport({ onCreated }: { onCreated?: (ticketId: string) => void }) {
  const t = useTranslations('mobile');
  const tc = useTranslations('common');
  const f = useFormat();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState<number | null>(null);
  // Staff (manager, supervisor, admin) may log a report without a photo; reporters need one.
  const { isStaff } = useAuth();

  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.categories.list() });
  const rooms = useQuery({ queryKey: ['rooms', 'all'], queryFn: () => api.rooms.list({ pageSize: 200 }) });

  const submit = useMutation({
    mutationFn: async () => {
      if (!file && !isStaff) throw new Error(t('photo'));
      const media = [];
      if (file) {
        const target = await api.media.uploadUrl({ contentType: file.type || 'image/jpeg', kind: 'BEFORE', sizeBytes: file.size, fileName: file.name });
        await api.uploadToSignedUrl(target, file);
        media.push({ key: target.key, type: target.type, takenAt: new Date().toISOString() });
      }
      return api.tickets.create({ title, description: description || undefined, categoryId, roomId, media });
    },
    onSuccess: (ticket) => {
      setDone(ticket.number);
      setTitle('');
      setDescription('');
      setFile(null);
      onCreated?.(ticket.id);
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reportTitle')}</CardTitle>
      </CardHeader>
      <CardContent>
        {done !== null ? (
          <p role="status" className="mb-4 rounded-md bg-status-closed/15 p-3 text-sm text-status-closed-fg">
            {t('submitted', { number: f.num(done) })}
          </p>
        ) : null}
        <form className="grid gap-4" onSubmit={onSubmit}>
          <Field label={t('titleField')} htmlFor="qr-title">
            <Input id="qr-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={tc('category')} htmlFor="qr-cat">
            <Select id="qr-cat" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="" />
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {f.tr(c.name)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('roomField')} htmlFor="qr-room">
            <Select id="qr-room" required value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="" />
              {rooms.data?.items.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {f.tr(r.name)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('descriptionField')} htmlFor="qr-desc">
            <Textarea id="qr-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label={isStaff ? t('photoOptional') : t('photo')} htmlFor="qr-photo">
            <label htmlFor="qr-photo" className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed p-3 text-sm">
              <Camera className="h-4 w-4" aria-hidden />
              <Bdi>{file ? file.name : t('photo')}</Bdi>
            </label>
            {/* No `capture`: phones then offer camera AND gallery. No `required` either — on a
                visually hidden input the browser blocks submit without showing why. */}
            <input
              id="qr-photo"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                submit.reset();
              }}
            />
          </Field>
          {submit.isError ? <ErrorState error={submit.error} /> : null}
          <Button type="submit" disabled={submit.isPending}>
            {submit.isPending ? <Spinner /> : null}
            {submit.isPending ? t('uploading') : t('submit')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
