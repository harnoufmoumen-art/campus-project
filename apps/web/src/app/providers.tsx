'use client';

import { useState, type ReactNode } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { Toaster, toast } from 'sonner';
import { ApiRequestError } from '@campus/api-client';
import { AuthProvider } from '@/lib/auth';
import { RealtimeProvider } from '@/lib/realtime';

export function Providers({ children, dir }: { children: ReactNode; dir: 'rtl' | 'ltr' }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, err) => !(err instanceof ApiRequestError && err.statusCode < 500) && count < 2,
          },
        },
        // Mutation errors: show the API's already-localized message.
        mutationCache: new MutationCache({
          onError: (err) => toast.error(err instanceof ApiRequestError ? err.message : String(err)),
        }),
        queryCache: new QueryCache({}),
      }),
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <DirectionProvider dir={dir}>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <RealtimeProvider>{children}</RealtimeProvider>
          </AuthProvider>
          <Toaster richColors closeButton position={dir === 'rtl' ? 'bottom-left' : 'bottom-right'} dir={dir} />
        </QueryClientProvider>
      </DirectionProvider>
    </ThemeProvider>
  );
}
