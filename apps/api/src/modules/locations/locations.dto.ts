import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { PaginationQuery } from '../../common/http/pagination';
import { TranslatableTextDto } from '../../common/http/translatable.dto';

const CODE = /^[A-Za-z0-9_\-.]{1,40}$/;

export class CreateCampusDto {
  @Matches(CODE)
  code: string;

  @ValidateNested()
  @Type(() => TranslatableTextDto)
  name: TranslatableTextDto;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  timezone?: string;
}
export class UpdateCampusDto extends PartialType(CreateCampusDto) {}

export class CreateBuildingDto {
  @IsUUID()
  campusId: string;

  @Matches(CODE)
  code: string;

  @ValidateNested()
  @Type(() => TranslatableTextDto)
  name: TranslatableTextDto;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;
}
export class UpdateBuildingDto extends PartialType(CreateBuildingDto) {}

export class CreateFloorDto {
  @IsUUID()
  buildingId: string;

  @IsInt()
  level: number;

  @ValidateNested()
  @Type(() => TranslatableTextDto)
  name: TranslatableTextDto;
}
export class UpdateFloorDto extends PartialType(CreateFloorDto) {}

export class CreateRoomDto {
  /** Building and campus are derived from the floor. */
  @IsUUID()
  floorId: string;

  @Matches(CODE)
  code: string;

  @ValidateNested()
  @Type(() => TranslatableTextDto)
  name: TranslatableTextDto;
}
export class UpdateRoomDto extends PartialType(CreateRoomDto) {}

export class CreateAssetDto {
  @IsUUID()
  roomId: string;

  @Matches(CODE)
  code: string;

  @ValidateNested()
  @Type(() => TranslatableTextDto)
  name: TranslatableTextDto;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  serialNumber?: string;
}
export class UpdateAssetDto extends PartialType(CreateAssetDto) {}

export class LocationListQuery extends PaginationQuery {
  @IsOptional() @IsUUID() campusId?: string;
  @IsOptional() @IsUUID() buildingId?: string;
  @IsOptional() @IsUUID() floorId?: string;
  @IsOptional() @IsUUID() roomId?: string;
  /** Matches code or any language of the name (Arabic-normalized). */
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

export class QrLabelQuery {
  /** Second language printed under the Arabic text. */
  @IsOptional()
  @IsIn(['fr', 'en'])
  secondary?: 'fr' | 'en';
}

export class RoomLabelsQuery extends QrLabelQuery {
  /** Comma-separated room ids (max 300). */
  @IsString()
  @MaxLength(12_000)
  ids: string;
}
