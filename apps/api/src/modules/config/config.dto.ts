import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Language, NotificationChannel, NotificationEvent, RecipientRole, Severity } from '@prisma/client';
import { TranslatableTextDto } from '../../common/http/translatable.dto';

export class CreateCategoryDto {
  @Matches(/^[A-Z0-9_]{2,40}$/)
  code: string;

  @ValidateNested()
  @Type(() => TranslatableTextDto)
  name: TranslatableTextDto;

  @IsOptional() @IsString() @MaxLength(60) icon?: string;
  @IsOptional() @IsEnum(Severity) defaultSeverity?: Severity;
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

export class CreateSlaPolicyDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsEnum(Severity) severity: Severity;
  /** Omit for the severity-wide fallback policy. */
  @IsOptional() @IsUUID() categoryId?: string;
  @IsInt() @Min(1) @Max(60 * 24 * 60) responseMinutes: number;
  @IsInt() @Min(1) @Max(60 * 24 * 60) resolutionMinutes: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateSlaPolicyDto extends PartialType(CreateSlaPolicyDto) {}

export class UpsertNotificationRuleDto {
  @IsArray() @ArrayUnique() @IsEnum(NotificationChannel, { each: true }) channels: NotificationChannel[];
  @IsArray() @ArrayUnique() @IsEnum(RecipientRole, { each: true }) recipients: RecipientRole[];
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class UpsertNotificationTemplateDto {
  @IsEnum(NotificationEvent) event: NotificationEvent;
  @IsEnum(Language) language: Language;
  @IsEnum(NotificationChannel) channel: NotificationChannel;
  /** Supports {{ticketNumber}} {{title}} {{status}} {{severity}} {{location}} {{dueAt}} {{reason}} {{technician}} {{author}} {{comment}} {{name}} */
  @IsString() @MinLength(1) @MaxLength(300) subject: string;
  @IsString() @MinLength(1) @MaxLength(5000) body: string;
}

export class UpsertTranslationDto {
  @IsEnum(Language) language: Language;
  /** Dotted key from packages/i18n, e.g. "status.NEW" or "notifications.TICKET_CREATED.title" */
  @Matches(/^[A-Za-z0-9_.]{2,200}$/) key: string;
  @IsString() @MaxLength(5000) value: string;
}

export class TranslationListQuery {
  @IsOptional() @IsEnum(Language) language?: Language;
}

export class TenantSettingsDto {
  /** Hours after RESOLVED before automatic closing (0 disables). */
  @IsOptional() @IsInt() @Min(0) @Max(24 * 30) autoCloseHours?: number;
  /** % of the resolution window at which the SLA warning fires. */
  @IsOptional() @IsInt() @Min(10) @Max(99) slaWarningPct?: number;
  @IsOptional() @IsEnum(Language) defaultLanguage?: Language;
  @IsOptional() @IsString() @MaxLength(60) timezone?: string;
}
