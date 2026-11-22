import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import sharp from 'sharp';
import { RequestCtx } from '../../common/context/request-context';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { MEDIA_QUEUE } from './media.service';

/** Generates 480px WebP thumbnails for uploaded images (EXIF-rotated). */
@Processor(MEDIA_QUEUE)
export class MediaProcessor extends WorkerHost {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<{ tenantId: string; mediaId: string; key: string }>) {
    const { tenantId, mediaId, key } = job.data;
    return RequestCtx.asTenant(tenantId, async () => {
      const original = await this.storage.getBuffer(key);
      const thumb = await sharp(original).rotate().resize(480, 480, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
      const thumbKey = key.replace(/\.[^.]+$/, '') + '.thumb.webp';
      await this.storage.put(thumbKey, thumb, 'image/webp');
      await this.prisma.db.ticketMedia.update({ where: { id: mediaId }, data: { thumbnailUrl: thumbKey } });
      this.logger.debug(`Thumbnail ${thumbKey}`);
    });
  }
}
