import { Injectable } from '@nestjs/common';
import { pickTranslation, translate, type Lang } from '@campus/i18n';
import * as QRCode from 'qrcode';
import { RequestCtx } from '../../common/context/request-context';
import { env } from '../../common/env';
import { I18nService } from '../../common/i18n/i18n.service';
import { escapeHtml, PdfService } from '../../common/pdf/pdf.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/app.exception';

type Tr = Partial<Record<Lang, string>>;

/** Printable A6 labels: Arabic (RTL) + French/English, with a QR code that deep-links to the room. */
@Injectable()
export class QrLabelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdf: PdfService,
    private readonly i18n: I18nService,
  ) {}

  /** The QR payload is a URL so a generic camera app opens the web fallback; the mobile app extracts the code. */
  qrPayload(qrCode: string) {
    return `${env.publicWebUrl.replace(/\/$/, '')}/r/${qrCode}`;
  }

  async roomLabel(roomId: string, secondary: 'fr' | 'en' = 'fr') {
    const room = await this.prisma.db.room.findUnique({ where: { id: roomId }, include: { building: true, floor: true } });
    if (!room) throw Errors.notFound('room');
    return this.render([room], secondary);
  }

  async buildingLabels(buildingId: string, secondary: 'fr' | 'en' = 'fr') {
    const rooms = await this.prisma.db.room.findMany({
      where: { buildingId },
      include: { building: true, floor: true },
      orderBy: { code: 'asc' },
    });
    if (!rooms.length) throw Errors.notFound('building');
    return this.render(rooms, secondary);
  }

  /** Batch labels for an arbitrary selection of rooms (dashboard multi-select). */
  async roomsLabels(roomIds: string[], secondary: 'fr' | 'en' = 'fr') {
    const rooms = await this.prisma.db.room.findMany({
      where: { id: { in: roomIds.slice(0, 300) } },
      include: { building: true, floor: true },
      orderBy: [{ buildingId: 'asc' }, { code: 'asc' }],
    });
    if (!rooms.length) throw Errors.notFound('room');
    return this.render(rooms, secondary);
  }

  private async render(
    rooms: { code: string; qrCode: string; name: unknown; building: { name: unknown }; floor: { name: unknown } }[],
    secondary: 'fr' | 'en',
  ): Promise<Buffer> {
    const ov = await this.i18n.overrides(RequestCtx.get()?.tenantId);
    const tAr = (k: string) => translate('ar', k, {}, ov);
    const tSec = (k: string) => translate(secondary, k, {}, ov);

    const pages = await Promise.all(
      rooms.map(async (r) => {
        const svg = await QRCode.toString(this.qrPayload(r.qrCode), { type: 'svg', errorCorrectionLevel: 'M', margin: 0 });
        const name = r.name as Tr;
        const building = r.building.name as Tr;
        const floor = r.floor.name as Tr;
        return `<section class="label">
  <div class="ar" dir="rtl" lang="ar">
    <div class="room">${escapeHtml(pickTranslation(name, 'ar'))}</div>
    <div class="meta">${escapeHtml(pickTranslation(building, 'ar'))} · ${escapeHtml(pickTranslation(floor, 'ar'))}</div>
  </div>
  <div class="sec" dir="ltr" lang="${secondary}">
    <div class="room">${escapeHtml(pickTranslation(name, secondary))}</div>
    <div class="meta">${escapeHtml(pickTranslation(building, secondary))} · ${escapeHtml(pickTranslation(floor, secondary))}</div>
  </div>
  <div class="qr">${svg}</div>
  <div class="code" dir="ltr">${escapeHtml(r.code)} · ${escapeHtml(r.qrCode)}</div>
  <div class="cta"><span dir="rtl" lang="ar">${escapeHtml(tAr('label.scanToReport'))}</span><span dir="ltr">${escapeHtml(tSec('label.scanToReport'))}</span></div>
</section>`;
      }),
    );

    const css = `
@page{size:A6;margin:0}
.label{width:105mm;height:148mm;padding:8mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;page-break-after:always;text-align:center}
.label:last-child{page-break-after:auto}
.room{font-size:17pt;font-weight:700;line-height:1.25}
.meta{font-size:9.5pt;color:#5b6573;margin-top:1mm}
.sec .room{font-size:13pt}
.qr{width:62mm;height:62mm}.qr svg{width:100%;height:100%}
.code{font-size:9pt;letter-spacing:.5px;color:#333}
.cta{display:flex;flex-direction:column;gap:1mm;font-size:10pt;font-weight:700;border-top:1px solid #ccc;padding-top:2mm;width:100%}`;
    const html = this.pdf.document('ar', 'QR labels', pages.join('\n'), css);
    return this.pdf.render(html, { format: 'A6', margin: '0' });
  }
}
