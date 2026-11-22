import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { pickTranslation, type Lang } from '@campus/i18n';
import { mergeMap, Observable } from 'rxjs';
import { RequestCtx } from '../context/request-context';
import { I18nService } from '../i18n/i18n.service';

const TRANSLATABLE_KEYS = ['name', 'title', 'label', 'description'];
const LABELLED_ENUMS: Record<string, string> = { status: 'status', severity: 'severity', role: 'role' };

const isTranslatable = (v: unknown): v is Record<Lang, string> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && ('ar' in v || 'fr' in v || 'en' in v) &&
  Object.values(v).every((x) => typeof x === 'string');

/**
 * Adds localized companions to every response object, in the request language:
 *   name: {ar,fr,en}  →  nameLocalized: "…"
 *   status: "IN_PROGRESS" → statusLabel: "En cours"  (also severity, role)
 * The raw values are kept so clients can switch language without refetching.
 */
@Injectable()
export class LocalizeInterceptor implements NestInterceptor {
  constructor(private readonly i18n: I18nService) {}

  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      mergeMap(async (body) => {
        if (body === null || body === undefined || body instanceof StreamableFile || Buffer.isBuffer(body)) return body;
        const lang = RequestCtx.lang();
        const t = await this.i18n.translator(lang);
        const seen = new WeakSet<object>();
        const walk = (node: unknown, depth: number): void => {
          if (!node || typeof node !== 'object' || depth > 8 || node instanceof Date || seen.has(node)) return;
          seen.add(node);
          if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
          const obj = node as Record<string, unknown>;
          for (const key of Object.keys(obj)) {
            const v = obj[key];
            if (TRANSLATABLE_KEYS.includes(key) && isTranslatable(v)) {
              obj[`${key}Localized`] = pickTranslation(v, lang);
            } else if (key in LABELLED_ENUMS && typeof v === 'string' && /^[A-Z_]+$/.test(v)) {
              const label = t(`${LABELLED_ENUMS[key]}.${v}`);
              if (label !== `${LABELLED_ENUMS[key]}.${v}`) obj[`${key}Label`] = label;
            } else if (v && typeof v === 'object') {
              walk(v, depth + 1);
            }
          }
        };
        walk(body, 0);
        return body;
      }),
    );
  }
}
