import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MediaKind, MediaType } from '@prisma/client';

export class UploadUrlDto {
  /** MIME type, e.g. image/jpeg, video/mp4, audio/m4a */
  @IsString()
  @MaxLength(100)
  contentType: string;

  @IsEnum(MediaKind)
  kind: MediaKind;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2 * 1024 * 1024 * 1024)
  sizeBytes: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fileName?: string;
}

/** Reference to an object the client already uploaded with a pre-signed URL. */
export class MediaInputDto {
  /** The `key` returned by POST /media/upload-url */
  @IsString()
  @MaxLength(500)
  key: string;

  @IsEnum(MediaType)
  type: MediaType;

  /** Optional client-generated thumbnail (required for nice video previews). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  thumbnailKey?: string;

  @IsOptional()
  @IsDateString()
  takenAt?: string;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;
}
