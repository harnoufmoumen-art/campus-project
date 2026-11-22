import { Global, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { env } from '../env';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/webm': 'weba',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-m4a': 'm4a',
};
export const ALLOWED_MIME = Object.keys(EXT_BY_MIME);

/**
 * S3/MinIO access. Two clients: `internal` talks to the bucket from the API container;
 * `signer` produces pre-signed URLs with the PUBLIC endpoint so browsers/phones can reach them.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly bucket = env.s3.bucket;
  private readonly internal = this.client(env.s3.endpoint);
  private readonly signer = this.client(env.s3.publicEndpoint);

  private client(endpoint: string) {
    return new S3Client({
      endpoint,
      region: env.s3.region,
      forcePathStyle: env.s3.forcePathStyle,
      credentials: { accessKeyId: env.s3.accessKey, secretAccessKey: env.s3.secretKey },
    });
  }

  async onModuleInit() {
    try {
      await this.internal.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.internal.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`Created bucket ${this.bucket}`);
      } catch (e) {
        this.logger.warn(`Bucket ${this.bucket} unavailable: ${(e as Error).message}`);
      }
    }
  }

  extensionFor(mime: string) {
    return EXT_BY_MIME[mime];
  }

  newUploadKey(tenantId: string, mime: string) {
    const d = new Date();
    const month = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return `tenants/${tenantId}/media/${month}/${randomUUID()}.${EXT_BY_MIME[mime] ?? 'bin'}`;
  }

  /** True when the key was issued for this tenant (prevents attaching other tenants' files). */
  isTenantKey(tenantId: string, key: string) {
    return key.startsWith(`tenants/${tenantId}/`) && !key.includes('..') && /^[\w\-./]+$/.test(key);
  }

  async presignPut(key: string, contentType: string, contentLength: number, expiresIn = 900) {
    const cmd = new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: contentLength });
    return getSignedUrl(this.signer, cmd, { expiresIn });
  }

  async presignGet(key: string, expiresIn = 3600) {
    return getSignedUrl(this.signer, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn });
  }

  async head(key: string): Promise<{ size: number; contentType?: string } | null> {
    try {
      const r = await this.internal.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: r.ContentLength ?? 0, contentType: r.ContentType };
    } catch {
      return null;
    }
  }

  async getBuffer(key: string): Promise<Buffer> {
    const r = await this.internal.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }

  async put(key: string, body: Buffer, contentType: string) {
    await this.internal.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
