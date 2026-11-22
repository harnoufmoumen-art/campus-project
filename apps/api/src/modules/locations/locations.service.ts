import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { RequestCtx } from '../../common/context/request-context';
import { Errors } from '../../common/errors/app.exception';
import { pageArgs, paginated } from '../../common/http/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CreateAssetDto,
  CreateBuildingDto,
  CreateCampusDto,
  CreateFloorDto,
  CreateRoomDto,
  LocationListQuery,
  UpdateAssetDto,
  UpdateBuildingDto,
  UpdateCampusDto,
  UpdateFloorDto,
  UpdateRoomDto,
} from './locations.dto';

/** Opaque, unguessable token for QR labels (not the room id, so labels can be re-issued). */
export const newQrCode = () => `R${randomBytes(9).toString('base64url').replace(/[-_]/g, 'x').toUpperCase()}`;

const nameSearch = (search?: string) =>
  search
    ? {
        OR: [
          { code: { contains: search, mode: 'insensitive' as const } },
          ...(['ar', 'fr', 'en'] as const).map((l) => ({
            name: { path: [l], string_contains: search },
          })),
        ],
      }
    : {};

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.db;
  }

  // ── Campuses ──
  async listCampuses(q: LocationListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.CampusWhereInput = { ...nameSearch(q.search) };
    const [items, total] = await Promise.all([
      this.db.campus.findMany({ where, skip, take, orderBy: { code: 'asc' } }),
      this.db.campus.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async getCampus(id: string) {
    return (await this.db.campus.findUnique({ where: { id } })) ?? Promise.reject(Errors.notFound('campus'));
  }
  async createCampus(dto: CreateCampusDto) {
    const row = await this.db.campus.create({ data: { ...dto, name: { ...dto.name }, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'campus.create', entity: 'Campus', entityId: row.id, after: row });
    return row;
  }
  async updateCampus(id: string, dto: UpdateCampusDto) {
    const before = await this.getCampus(id);
    const row = await this.db.campus.update({ where: { id }, data: { ...dto, name: dto.name ? { ...dto.name } : undefined } });
    await this.audit.log({ action: 'campus.update', entity: 'Campus', entityId: id, before, after: row });
    return row;
  }
  async deleteCampus(id: string) {
    const before = await this.getCampus(id);
    await this.db.campus.delete({ where: { id } });
    await this.audit.log({ action: 'campus.delete', entity: 'Campus', entityId: id, before });
  }

  // ── Buildings ──
  async listBuildings(q: LocationListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.BuildingWhereInput = { campusId: q.campusId, ...nameSearch(q.search) };
    const [items, total] = await Promise.all([
      this.db.building.findMany({ where, skip, take, orderBy: { code: 'asc' } }),
      this.db.building.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async getBuilding(id: string) {
    return (await this.db.building.findUnique({ where: { id } })) ?? Promise.reject(Errors.notFound('building'));
  }
  async createBuilding(dto: CreateBuildingDto) {
    await this.getCampus(dto.campusId);
    const row = await this.db.building.create({ data: { ...dto, name: { ...dto.name }, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'building.create', entity: 'Building', entityId: row.id, after: row });
    return row;
  }
  async updateBuilding(id: string, dto: UpdateBuildingDto) {
    const before = await this.getBuilding(id);
    if (dto.campusId) await this.getCampus(dto.campusId);
    const row = await this.db.building.update({ where: { id }, data: { ...dto, name: dto.name ? { ...dto.name } : undefined } });
    await this.audit.log({ action: 'building.update', entity: 'Building', entityId: id, before, after: row });
    return row;
  }
  async deleteBuilding(id: string) {
    const before = await this.getBuilding(id);
    await this.db.building.delete({ where: { id } });
    await this.audit.log({ action: 'building.delete', entity: 'Building', entityId: id, before });
  }

  // ── Floors ──
  async listFloors(q: LocationListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.FloorWhereInput = { buildingId: q.buildingId };
    const [items, total] = await Promise.all([
      this.db.floor.findMany({ where, skip, take, orderBy: [{ buildingId: 'asc' }, { level: 'asc' }] }),
      this.db.floor.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async getFloor(id: string) {
    return (await this.db.floor.findUnique({ where: { id } })) ?? Promise.reject(Errors.notFound('floor'));
  }
  async createFloor(dto: CreateFloorDto) {
    await this.getBuilding(dto.buildingId);
    const row = await this.db.floor.create({ data: { ...dto, name: { ...dto.name }, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'floor.create', entity: 'Floor', entityId: row.id, after: row });
    return row;
  }
  async updateFloor(id: string, dto: UpdateFloorDto) {
    const before = await this.getFloor(id);
    if (dto.buildingId) await this.getBuilding(dto.buildingId);
    const row = await this.db.floor.update({ where: { id }, data: { ...dto, name: dto.name ? { ...dto.name } : undefined } });
    await this.audit.log({ action: 'floor.update', entity: 'Floor', entityId: id, before, after: row });
    return row;
  }
  async deleteFloor(id: string) {
    const before = await this.getFloor(id);
    await this.db.floor.delete({ where: { id } });
    await this.audit.log({ action: 'floor.delete', entity: 'Floor', entityId: id, before });
  }

  // ── Rooms ──
  async listRooms(q: LocationListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.RoomWhereInput = {
      campusId: q.campusId,
      buildingId: q.buildingId,
      floorId: q.floorId,
      ...nameSearch(q.search),
    };
    const [items, total] = await Promise.all([
      this.db.room.findMany({ where, skip, take, orderBy: [{ buildingId: 'asc' }, { code: 'asc' }] }),
      this.db.room.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async getRoom(id: string) {
    return (await this.db.room.findUnique({ where: { id } })) ?? Promise.reject(Errors.notFound('room'));
  }
  /** Used by the mobile QR scanner: resolves the full location chain and assets in one call. */
  async roomByQr(code: string) {
    const room = await this.db.room.findUnique({
      where: { qrCode: code.trim().toUpperCase() },
      include: { floor: true, building: true, campus: true, assets: { orderBy: { code: 'asc' } } },
    });
    if (!room) throw Errors.qrNotFound();
    return room;
  }
  async createRoom(dto: CreateRoomDto) {
    const floor = await this.db.floor.findUnique({ where: { id: dto.floorId }, include: { building: true } });
    if (!floor) throw Errors.notFound('floor');
    const row = await this.db.room.create({
      data: {
        tenantId: floor.tenantId,
        floorId: floor.id,
        buildingId: floor.buildingId,
        campusId: floor.building.campusId,
        code: dto.code,
        name: { ...dto.name },
        qrCode: newQrCode(),
      },
    });
    await this.audit.log({ action: 'room.create', entity: 'Room', entityId: row.id, after: row });
    return row;
  }
  async updateRoom(id: string, dto: UpdateRoomDto) {
    const before = await this.getRoom(id);
    let location = {};
    if (dto.floorId && dto.floorId !== before.floorId) {
      const floor = await this.db.floor.findUnique({ where: { id: dto.floorId }, include: { building: true } });
      if (!floor) throw Errors.notFound('floor');
      location = { floorId: floor.id, buildingId: floor.buildingId, campusId: floor.building.campusId };
    }
    const row = await this.db.room.update({
      where: { id },
      data: { code: dto.code, name: dto.name ? { ...dto.name } : undefined, ...location },
    });
    await this.audit.log({ action: 'room.update', entity: 'Room', entityId: id, before, after: row });
    return row;
  }
  /** Invalidate a printed label (e.g. stolen/damaged) by issuing a new QR code. */
  async regenerateQr(id: string) {
    const before = await this.getRoom(id);
    const row = await this.db.room.update({ where: { id }, data: { qrCode: newQrCode() } });
    await this.audit.log({ action: 'room.qr_regenerate', entity: 'Room', entityId: id, before: { qrCode: before.qrCode }, after: { qrCode: row.qrCode } });
    return row;
  }
  async deleteRoom(id: string) {
    const before = await this.getRoom(id);
    await this.db.room.delete({ where: { id } });
    await this.audit.log({ action: 'room.delete', entity: 'Room', entityId: id, before });
  }

  // ── Assets ──
  async listAssets(q: LocationListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.AssetWhereInput = {
      roomId: q.roomId,
      room: q.buildingId || q.campusId ? { buildingId: q.buildingId, campusId: q.campusId } : undefined,
      ...nameSearch(q.search),
    };
    const [items, total] = await Promise.all([
      this.db.asset.findMany({ where, skip, take, orderBy: { code: 'asc' } }),
      this.db.asset.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async getAsset(id: string) {
    return (await this.db.asset.findUnique({ where: { id } })) ?? Promise.reject(Errors.notFound('asset'));
  }
  async createAsset(dto: CreateAssetDto) {
    await this.getRoom(dto.roomId);
    const row = await this.db.asset.create({ data: { ...dto, name: { ...dto.name }, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'asset.create', entity: 'Asset', entityId: row.id, after: row });
    return row;
  }
  async updateAsset(id: string, dto: UpdateAssetDto) {
    const before = await this.getAsset(id);
    if (dto.roomId) await this.getRoom(dto.roomId);
    const row = await this.db.asset.update({ where: { id }, data: { ...dto, name: dto.name ? { ...dto.name } : undefined } });
    await this.audit.log({ action: 'asset.update', entity: 'Asset', entityId: id, before, after: row });
    return row;
  }
  async deleteAsset(id: string) {
    const before = await this.getAsset(id);
    await this.db.asset.delete({ where: { id } });
    await this.audit.log({ action: 'asset.delete', entity: 'Asset', entityId: id, before });
  }
}
