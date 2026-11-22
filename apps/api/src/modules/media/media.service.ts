import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { MediaKind, MediaType, Prisma, TicketMedia } from '@prisma/client';
import { Queue } from 'bullmq';
import { RequestCtx } from '../../common/context/request-context';
import { env } from '../../common/env';
import { Errors } from '../../common/errors/app.exception';
import { ALLOWED_MIME, StorageService } from '../../common/storage/storage.service';
import { MediaInputDto, UploadUrlDto } from './media.dto';

export const MEDIA_QUEUE = 'media';

const typeOfMime = (mime: string): MediaType | null =>
  mime.startsWith('image/') ? 'IMAGE' : mime.startsWith('video/') ? 'VIDEO' : mime.startsWith('audio/') ? 'AUDIO' : null;

@Injectable()
export class MediaService {
  constructor(
    private readonly storage: StorageService,
    @InjectQueue(MEDIA_QUEUE) private readonly queue: Queue,
  ) {}

  /** Issue a short-lived pre-signed PUT URL; the client uploads directly to S3/MinIO. */
  async createUploadUrl(dto: UploadUrlDto) {
    const mime = dto.contentType.toLowerCase();
    const type = typeOfMime(mime);
    if (!type || !ALLOWED_MIME.includes(mime)) throw Errors.unsupportedMediaType(dto.contentType);
    const max =
      type === 'IMAGE' ? env.media.maxImageBytes : type === 'VIDEO' ? env.media.maxVideoBytes : env.media.maxAudioBytes;
    if (dto.sizeBytes > max) throw Errors.mediaTooLarge(Math.round(max / 1024 / 1024));

    const key = this.storage.newUploadKey(RequestCtx.tenantId(), mime);
    const expiresIn = 900;
    const uploadUrl = await this.storage.presignPut(key, mime, dto.sizeBytes, expiresIn);
    return {
      key,
      type,
      kind: dto.kind,
      uploadUrl,
      method: 'PUT' as const,
      headers: { 'Content-Type': mime, 'Content-Length': String(dto.sizeBytes) },
      expiresIn,
    };
  }

  /**
   * Validate client-supplied media references (tenant-owned key, object exists, type matches)
   * and return rows ready for a nested `createMany`.
   */
  async prepare(inputs: MediaInputDto[], kind: MediaKind, uploadedById: string) {
    const tenantId = RequestCtx.tenantId();
    return Promise.all(
      inputs.map(async (m): Promise<Prisma.TicketMediaCreateManyTicketInput> => {
        if (!this.storage.isTenantKey(tenantId, m.key)) throw Errors.mediaKeyInvalid();
        if (m.thumbnailKey && !this.storage.isTenantKey(tenantId, m.thumbnailKey)) throw Errors.mediaKeyInvalid();
        const head = await this.storage.head(m.key);
        if (!head) throw Errors.mediaNotFound();
        const actual = head.contentType ? typeOfMime(head.contentType) : null;
        if (actual && actual !== m.type) throw Errors.unsupportedMediaType(head.contentType!);
        return {
          tenantId,
          kind,
          type: m.type,
          url: m.key,
          thumbnailUrl: m.thumbnailKey ?? null,
          takenAt: m.takenAt ? new Date(m.takenAt) : null,
          lat: m.lat ?? null,
          lng: m.lng ?? null,
          uploadedById,
        };
      }),
    );
  }

  /** Queue server-side thumbnails for images that came without one. */
  async queueThumbnails(rows: Pick<TicketMedia, 'id' | 'type' | 'thumbnailUrl' | 'url'>[]) {
    const tenantId = RequestCtx.tenantId();
    const jobs = rows
      .filter((r) => r.type === 'IMAGE' && !r.thumbnailUrl)
      .map((r) => ({ name: 'thumbnail', data: { tenantId, mediaId: r.id, key: r.url }, opts: { attempts: 3, removeOnComplete: true } }));
    if (jobs.length) await this.queue.addBulk(jobs);
  }

  /** Replace storage keys with short-lived signed GET URLs for API responses. */
  async sign<T extends { url: string; thumbnailUrl: string | null }>(media: T[]): Promise<T[]> {
    return Promise.all(
      media.map(async (m) => ({
        ...m,
        url: await this.storage.presignGet(m.url),
        thumbnailUrl: m.thumbnailUrl ? await this.storage.presignGet(m.thumbnailUrl) : null,
      })),
    );
  }
}
