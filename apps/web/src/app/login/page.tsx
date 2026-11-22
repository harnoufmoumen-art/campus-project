'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Wrench } from 'lucide-react';
import { ApiRequestError } from '@campus/api-client';
import { Spinner } from '@/components/common';
import { LanguageSwitcher } from '@/components/shell/topbar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { useAuth } from '@/lib/auth';

function LoginForm() {
  const t = useTranslations('auth');
  const { login } = useAuth();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await login({ email, password, tenantSlug: tenantSlug || undefined });
      const next = params.get('next');
      // Full reload so the server picks up the user's language cookie (dir/lang on <html>).
      window.location.assign(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : String(err));
      setPending(false);
    }
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="items-center text-center">
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground" aria-hidden>
          <Wrench className="h-6 w-6" />
        </div>
        <CardTitle className="text-xl">{t('title')}</CardTitle>
        <CardDescription>{t('subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4" onSubmit={onSubmit} noValidate={false}>
          {error ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Field label={t('email')} htmlFor="email">
            <Input id="email" type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('password')} htmlFor="password">
            <Input id="password" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label={t('tenant')} htmlFor="tenant" hint={t('tenantHint')}>
            <Input id="tenant" dir="ltr" value={tenantSlug} onChange={(e) => setTenantSlug(e.target.value)} />
          </Field>
          <Button type="submit" disabled={pending} className="mt-2">
            {pending ? <Spinner /> : null}
            {pending ? t('signingIn') : t('submit')}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{t('staffOnly')}</p>
        </form>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-gradient-to-b from-primary/10 to-background p-4">
      <div className="absolute end-4 top-4">
        <LanguageSwitcher />
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
