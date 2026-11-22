import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CalendarPreference, DigitStyle, Language, RoleName } from '@prisma/client';
import { PaginationQuery } from '../../common/http/pagination';

export class CreateUserDto {
  @IsEmail()
  @Transform(({ value }) => String(value).trim().toLowerCase())
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsEnum(RoleName)
  role: RoleName;

  @IsOptional() @IsEnum(Language) preferredLanguage?: Language;
  @IsOptional() @IsEnum(DigitStyle) digitStyle?: DigitStyle;
  @IsOptional() @IsEnum(CalendarPreference) calendarPreference?: CalendarPreference;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsUUID() campusId?: string;
  @IsOptional() @IsUUID() primaryBuildingId?: string;
}

export class UpdateUserDto extends PartialType(OmitType(CreateUserDto, ['email'] as const)) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Fields a user may change on their own profile. */
export class UpdateMeDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) fullName?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsEnum(Language) preferredLanguage?: Language;
  @IsOptional() @IsEnum(DigitStyle) digitStyle?: DigitStyle;
  @IsOptional() @IsEnum(CalendarPreference) calendarPreference?: CalendarPreference;
  @IsOptional() @IsString() currentPassword?: string;
  @IsOptional() @IsString() @MinLength(8) @MaxLength(200) newPassword?: string;
}

export class UserListQuery extends PaginationQuery {
  @IsOptional() @IsEnum(RoleName) role?: RoleName;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsUUID() campusId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() active?: boolean;
}

export class CreateTeamDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsOptional() @IsUUID() campusId?: string;
  @IsOptional() @IsUUID() supervisorId?: string;
}
export class UpdateTeamDto extends PartialType(CreateTeamDto) {}

export class CreateShiftDto {
  @IsUUID() userId: string;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
}
export class UpdateShiftDto extends PartialType(OmitType(CreateShiftDto, ['userId'] as const)) {}

/** Repeat a daily time window over a date range (generates concrete Shift rows). */
export class BulkShiftDto {
  @IsArray() @ArrayMaxSize(200) @IsUUID('all', { each: true }) userIds: string[];
  /** First day (YYYY-MM-DD, campus local date interpreted as UTC). */
  @IsDateString() fromDate: string;
  @IsDateString() toDate: string;
  /** HH:mm */
  @IsString() startTime: string;
  /** HH:mm (may be < startTime for overnight shifts) */
  @IsString() endTime: string;
  /** 0 = Sunday … 6 = Saturday */
  @IsOptional() @IsArray() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays?: number[];
}

export class ShiftListQuery extends PaginationQuery {
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export class CreateSkillDto {
  @IsUUID() userId: string;
  @IsUUID() categoryId: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) level?: number;
}
export class UpdateSkillDto {
  @IsInt() @Min(1) @Max(5) level: number;
}
export class SkillListQuery extends PaginationQuery {
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() categoryId?: string;
}

export class SetSkillsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SkillItemDto)
  skills: SkillItemDto[];
}
export class SkillItemDto {
  @IsUUID() categoryId: string;
  @IsInt() @Min(1) @Max(5) level: number;
}
