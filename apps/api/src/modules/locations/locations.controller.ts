import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { ADMINS, Roles } from '../../common/auth/decorators';
import {
  CreateAssetDto,
  CreateBuildingDto,
  CreateCampusDto,
  CreateFloorDto,
  CreateRoomDto,
  LocationListQuery,
  QrLabelQuery,
  RoomLabelsQuery,
  UpdateAssetDto,
  UpdateBuildingDto,
  UpdateCampusDto,
  UpdateFloorDto,
  UpdateRoomDto,
} from './locations.dto';
import { LocationsService } from './locations.service';
import { QrLabelService } from './qr-label.service';

const Id = () => Param('id', ParseUUIDPipe);
const pdf = (buf: Buffer, name: string) =>
  new StreamableFile(buf, { type: 'application/pdf', disposition: `inline; filename="${name}"` });

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('campuses')
export class CampusesController {
  constructor(private readonly svc: LocationsService) {}
  @Get() list(@Query() q: LocationListQuery) { return this.svc.listCampuses(q); }
  @Get(':id') get(@Id() id: string) { return this.svc.getCampus(id); }
  @Roles(...ADMINS) @Post() create(@Body() dto: CreateCampusDto) { return this.svc.createCampus(dto); }
  @Roles(...ADMINS) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateCampusDto) { return this.svc.updateCampus(id, dto); }
  @Roles(...ADMINS) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteCampus(id); }
}

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('buildings')
export class BuildingsController {
  constructor(private readonly svc: LocationsService, private readonly labels: QrLabelService) {}
  @Get() list(@Query() q: LocationListQuery) { return this.svc.listBuildings(q); }
  @Get(':id') get(@Id() id: string) { return this.svc.getBuilding(id); }
  @Roles(...ADMINS) @Post() create(@Body() dto: CreateBuildingDto) { return this.svc.createBuilding(dto); }
  @Roles(...ADMINS) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateBuildingDto) { return this.svc.updateBuilding(id, dto); }
  @Roles(...ADMINS) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteBuilding(id); }

  /** All room labels of a building in one PDF (one A6 page per room). */
  @Roles('SUPERVISOR', 'ADMIN')
  @Get(':id/qr-labels.pdf')
  @ApiProduces('application/pdf')
  async labelsPdf(@Id() id: string, @Query() q: QrLabelQuery) {
    return pdf(await this.labels.buildingLabels(id, q.secondary), `building-${id}-labels.pdf`);
  }
}

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('floors')
export class FloorsController {
  constructor(private readonly svc: LocationsService) {}
  @Get() list(@Query() q: LocationListQuery) { return this.svc.listFloors(q); }
  @Get(':id') get(@Id() id: string) { return this.svc.getFloor(id); }
  @Roles(...ADMINS) @Post() create(@Body() dto: CreateFloorDto) { return this.svc.createFloor(dto); }
  @Roles(...ADMINS) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateFloorDto) { return this.svc.updateFloor(id, dto); }
  @Roles(...ADMINS) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteFloor(id); }
}

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('rooms')
export class RoomsController {
  constructor(private readonly svc: LocationsService, private readonly labels: QrLabelService) {}
  @Get() list(@Query() q: LocationListQuery) { return this.svc.listRooms(q); }

  /** Resolve a scanned QR code to the room with its floor, building, campus and assets (mobile). */
  @Get('by-qr/:code')
  byQr(@Param('code') code: string) { return this.svc.roomByQr(code); }

  /** Batch labels for selected rooms: ?ids=uuid,uuid,…  (declared before :id on purpose) */
  @Roles('SUPERVISOR', 'ADMIN')
  @Get('qr-labels.pdf')
  @ApiProduces('application/pdf')
  async batchLabels(@Query() q: RoomLabelsQuery) {
    const list = q.ids.split(',').map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s));
    return pdf(await this.labels.roomsLabels(list, q.secondary), 'room-labels.pdf');
  }

  @Get(':id') get(@Id() id: string) { return this.svc.getRoom(id); }

  /** Bilingual (Arabic + fr|en) printable A6 QR label. */
  @Roles('SUPERVISOR', 'ADMIN')
  @Get(':id/qr-label.pdf')
  @ApiProduces('application/pdf')
  @Header('Cache-Control', 'no-store')
  async label(@Id() id: string, @Query() q: QrLabelQuery) {
    return pdf(await this.labels.roomLabel(id, q.secondary), `room-${id}-label.pdf`);
  }

  @Roles(...ADMINS) @Post() create(@Body() dto: CreateRoomDto) { return this.svc.createRoom(dto); }
  @Roles(...ADMINS) @Post(':id/regenerate-qr') regenerate(@Id() id: string) { return this.svc.regenerateQr(id); }
  @Roles(...ADMINS) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateRoomDto) { return this.svc.updateRoom(id, dto); }
  @Roles(...ADMINS) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteRoom(id); }
}

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('assets')
export class AssetsController {
  constructor(private readonly svc: LocationsService) {}
  @Get() list(@Query() q: LocationListQuery) { return this.svc.listAssets(q); }
  @Get(':id') get(@Id() id: string) { return this.svc.getAsset(id); }
  @Roles(...ADMINS) @Post() create(@Body() dto: CreateAssetDto) { return this.svc.createAsset(dto); }
  @Roles(...ADMINS) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateAssetDto) { return this.svc.updateAsset(id, dto); }
  @Roles(...ADMINS) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteAsset(id); }
}
