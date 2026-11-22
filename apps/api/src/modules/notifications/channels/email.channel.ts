import { Injectable } from '@nestjs/common';
import { dir, type Lang } from '@campus/i18n';
import * as nodemailer from 'nodemailer';
import { env } from '../../../common/env';
import { escapeHtml } from '../../../common/pdf/pdf.service';

export interface EmailMessage {
  to: string;
  lang: Lang;
  subject: string;
  greeting: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footer: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/** SMTP email. Arabic messages are rendered with dir="rtl" and an Arabic-capable font stack. */
@Injectable()
export class EmailChannel {
  private readonly transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });

  render(m: EmailMessage): string {
    const d = dir(m.lang);
    const align = d === 'rtl' ? 'right' : 'left';
    const cta = m.ctaUrl
      ? `<p style="margin:24px 0"><a href="${escapeHtml(m.ctaUrl)}" style="background:#1f5eff;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(m.ctaLabel)}</a></p>`
      : '';
    return `<!doctype html>
<html lang="${m.lang}" dir="${d}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body dir="${d}" style="margin:0;background:#f4f6f8">
  <div dir="${d}" style="max-width:560px;margin:0 auto;padding:24px;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;text-align:${align};color:#1a1a1a">
    <div style="background:#fff;border-radius:10px;padding:24px">
      <p style="margin:0 0 12px">${escapeHtml(m.greeting)}</p>
      <h2 style="margin:0 0 12px;font-size:18px">${escapeHtml(m.subject)}</h2>
      <p style="margin:0;line-height:1.6;white-space:pre-line">${escapeHtml(m.body)}</p>
      ${cta}
    </div>
    <p style="font-size:12px;color:#6b7280;margin-top:16px">${escapeHtml(m.footer)}</p>
  </div>
</body></html>`;
  }

  async send(m: EmailMessage) {
    await this.transport.sendMail({
      from: env.smtp.from,
      to: m.to,
      subject: m.subject,
      text: `${m.greeting}\n\n${m.body}${m.ctaUrl ? `\n\n${m.ctaUrl}` : ''}`,
      html: this.render(m),
      headers: { 'Content-Language': m.lang },
      attachments: m.attachments,
    });
  }
}
