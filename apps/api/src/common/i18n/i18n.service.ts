import { Global, Injectable, Module } from '@nestjs/common';
import { pickTranslation, translate, type Lang } from '@campus/i18n';
import { RequestCtx } from '../context/request-context';
import { PrismaService } from '../prisma/prisma.service';

type Overrides = Partial<Record<Lang, Record<string, string>>>;
const TTL_MS = 60_000;

/**
 * Translation service: packages/i18n messages + per-tenant overrides from the
 * Translation table (managed via /config/translations), cached for 60 s.
 */
@Injectable()
export class I18nService {
  private cache = new Map<string, { at: number; overrides: Overrides }>();

  constructor(private readonly prisma: PrismaService) {}

  async overrides(tenantId?: string): Promise<Overrides | undefined> {
    if (!tenantId) return undefined;
    const hit = this.cache.get(tenantId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.overrides;
    const rows = await this.prisma.raw.translation.findMany({ where: { tenantId } });
    const overrides: Overrides = {};
    for (const r of rows) (overrides[r.language] ??= {})[r.key] = r.value;
    this.cache.set(tenantId, { at: Date.now(), overrides });
    return overrides;
  }

  invalidate(tenantId: string) {
    this.cache.delete(tenantId);
  }

  async t(
    key: string,
    params: Record<string, unknown> = {},
    lang: Lang = RequestCtx.lang(),
    tenantId: string | undefined = RequestCtx.get()?.tenantId,
  ): Promise<string> {
    return translate(lang, key, params, await this.overrides(tenantId));
  }

  /** Returns a synchronous translator bound to a language + tenant (for loops/templates). */
  async translator(lang: Lang = RequestCtx.lang(), tenantId: string | undefined = RequestCtx.get()?.tenantId) {
    const overrides = await this.overrides(tenantId);
    return (key: string, params?: Record<string, unknown>) => translate(lang, key, params, overrides);
  }

  pick(value: unknown, lang: Lang = RequestCtx.lang()): string {
    return pickTranslation(value as Record<Lang, string> | null, lang);
  }
}

@Global()
@Module({ providers: [I18nService], exports: [I18nService] })
export class I18nModule {}
