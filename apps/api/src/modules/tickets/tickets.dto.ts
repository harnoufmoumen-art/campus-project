import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Language, Severity, TicketStatus } from '@prisma/client';
import { PaginationQuery } from '../../common/http/pagination';
import { MediaInputDto } from '../media/media.dto';

const toArray = ({ value }: { value: unknown }) =>
  value === undefined || value === '' ? undefined : Array.isArray(value) ? value : String(value).split(',');

export class CreateTicketDto {
  // Trim first so a title of only spaces counts as empty.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsUUID()
  categoryId: string;

  /** Defaults to the category's default severity. */
  @IsOptional()
  @IsEnum(Severity)
  severity?: Severity;

  /** Preferred: set by the QR scan. Campus/building/floor are derived from it. */
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsUUID()
  assetId?: string;

  /** Required when neither roomId nor assetId is given (outdoor issues, corridors…). */
  @ValidateIf((o: CreateTicketDto) => !o.roomId && !o.assetId)
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsUUID()
  buildingId?: string;

  /** Language the reporter wrote in; defaults to the request language. */
  @IsOptional()
  @IsEnum(Language)
  originalLanguage?: Language;

  /** BEFORE photo/video/audio (keys from POST /media/upload-url). Required for reporters; optional for staff. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MediaInputDto)
  media?: MediaInputDto[];
}

export class TicketListQuery extends PaginationQuery {
  @IsOptional()
  @Transform(toArray)
  @IsEnum(TicketStatus, { each: true })
  status?: TicketStatus[];

  @IsOptional()
  @Transform(toArray)
  @IsEnum(Severity, { each: true })
  severity?: Severity[];

  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() campusId?: string;
  @IsOptional() @IsUUID() buildingId?: string;
  @IsOptional() @IsUUID() roomId?: string;
  @IsOptional() @IsUUID() technicianId?: string;
  @IsOptional() @IsUUID() reporterId?: string;

  /** created on/after (ISO 8601) */
  @IsOptional() @IsDateString() from?: string;
  /** created before (ISO 8601) */
  @IsOptional() @IsDateString() to?: string;

  /** Only tickets whose SLA was breached. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  breached?: boolean;

  /** Free text; Arabic-normalized. "#123" or "123" also matches the ticket number. */
  @IsOptional() @IsString() @MaxLength(200) search?: string;

  @IsOptional()
  @IsIn(['createdAt', '-createdAt', 'resolutionDueAt', '-resolutionDueAt', 'severity', '-severity', 'updatedAt', '-updatedAt'])
  sort?: string;
}

export class AssignTicketDto {
  @IsUUID()
  technicianId: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ReasonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class OptionalReasonDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class ResolveTicketDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  note: string;

  /** At least one AFTER photo/video (keys from POST /media/upload-url). */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MediaInputDto)
  media: MediaInputDto[];
}

export class VerifyTicketDto {
  @IsIn(['confirm', 'reject'])
  decision: 'confirm' | 'reject';

  /** Required when rejecting. */
  @ValidateIf((o: VerifyTicketDto) => o.decision === 'reject')
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason?: string;
}

export class ChangeSeverityDto {
  @IsEnum(Severity)
  severity: Severity;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class MarkDuplicateDto {
  @IsUUID()
  duplicateOfId: string;
}

export class CreateCommentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body: string;

  /** Staff-only note hidden from the reporter. */
  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

export class CreateRatingDto {
  @IsInt()
  @Min(1)
  @Max(5)
  score: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}
