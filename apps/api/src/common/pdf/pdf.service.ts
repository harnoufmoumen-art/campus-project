import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { dir, type Lang } from '@campus/i18n';
import type { Browser } from 'playwright';
import { env } from '../env';

const ARABIC_RANGE = 'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC';
const LATIN_RANGE = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

/** Inline IBM Plex Sans Arabic (Arabic + Latin subsets) as base64 so PDFs render offline. */
function buildFontCss(): string {
  try {
    const root = dirname(require.resolve('@fontsource/ibm-plex-sans-arabic/package.json'));
    const face = (subset: string, weight: number, range: string) => {
      const file = join(root, 'files', `ibm-plex-sans-arabic-${subset}-${weight}-normal.woff2`);
      const b64 = readFileSync(file).toString('base64');
      return `@font-face{font-family:'IBM Plex Sans Arabic';font-style:normal;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${range};}`;
    };
    return [400, 700].flatMap((w) => [face('arabic', w, ARABIC_RANGE), face('latin', w, LATIN_RANGE)]).join('\n');
  } catch (e) {
    new Logger('PdfService').warn(`Embedded font unavailable (${(e as Error).message}); falling back to Google Fonts`);
    return "@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&display=block');";
  }
}

/** HTML → PDF via headless Chromium (Playwright), with Arabic shaping and RTL support. */
@Injectable()
export class PdfService implements OnModuleDestroy {
  private readonly logger = new Logger(PdfService.name);
  private browser?: Promise<Browser>;
  private fontCss?: string;

  private getBrowser() {
    this.browser ??= import('playwright').then(({ chromium }) =>
      chromium.launch({ executablePath: env.chromiumPath, args: ['--no-sandbox', '--font-render-hinting=none'] }),
    );
    return this.browser;
  }

  /** Wraps body HTML in a full document with fonts, direction and base styles. */
  document(lang: Lang, title: string, body: string, extraCss = ''): string {
    this.fontCss ??= buildFontCss();
    return `<!doctype html>
<html lang="${lang}" dir="${dir(lang)}">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
${this.fontCss}
*{box-sizing:border-box}
body{font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;font-size:11pt;color:#1a1a1a;margin:0}
h1,h2,h3{margin:0 0 8px}
table{width:100%;border-collapse:collapse;margin:8px 0 16px}
th,td{border:1px solid #d0d4da;padding:6px 8px;text-align:start;vertical-align:top}
th{background:#f1f3f6;font-weight:700}
.num{font-variant-numeric:tabular-nums;text-align:end}
.muted{color:#5b6573}
${extraCss}
</style></head>
<body>${body}</body></html>`;
  }

  async render(html: string, opts: { format?: 'A4' | 'A6'; landscape?: boolean; margin?: string } = {}): Promise<Buffer> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();
    try {
      await page.setContent(html, { waitUntil: 'networkidle' });
      await page.evaluate('document.fonts.ready');
      const margin = opts.margin ?? '12mm';
      return await page.pdf({
        format: opts.format ?? 'A4',
        landscape: opts.landscape,
        printBackground: true,
        margin: { top: margin, bottom: margin, left: margin, right: margin },
      });
    } finally {
      await page.close();
    }
  }

  async onModuleDestroy() {
    if (this.browser) {
      try {
        await (await this.browser).close();
      } catch (e) {
        this.logger.warn((e as Error).message);
      }
    }
  }
}

export function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

@Global()
@Module({ providers: [PdfService], exports: [PdfService] })
export class PdfModule {}
