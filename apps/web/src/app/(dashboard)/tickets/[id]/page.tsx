'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronBack } from '@/components/common';
import { TicketDetailView } from '@/components/tickets/ticket-detail';
import { Card } from '@/components/ui/card';

export default function TicketPage({ params }: { params: { id: string } }) {
  const t = useTranslations('common');
  const tn = useTranslations('nav');
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/tickets" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronBack className="h-4 w-4" />
        {t('back')} · {tn('tickets')}
      </Link>
      <Card className="overflow-hidden">
        <TicketDetailView id={params.id} />
      </Card>
    </div>
  );
}
