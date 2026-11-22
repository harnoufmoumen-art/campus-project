import { Injectable } from '@nestjs/common';
import { Prisma, RoleName } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { Errors } from '../../common/errors/app.exception';
import { pageArgs, paginated } from '../../common/http/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toUserDto } from '../auth/auth.service';
import {
  BulkShiftDto,
  CreateShiftDto,
  CreateSkillDto,
  CreateTeamDto,
  CreateUserDto,
  ShiftListQuery,
  SkillListQuery,
  UpdateMeDto,
  UpdateShiftDto,
  UpdateSkillDto,
  UpdateTeamDto,
  UpdateUserDto,
  UserListQuery,
} from './users.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.db;
  }

  private async roleId(name: RoleName) {
    const existing = await this.db.role.findFirst({ where: { name } });
    if (existing) return existing.id;
    const created = await this.db.role.create({ data: { tenantId: RequestCtx.tenantId(), name } });
    return created.id;
  }

  private guardRole(actor: AuthUser, role?: RoleName) {
    if (role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') throw Errors.forbidden();
  }

  // ── Users ──
  async list(q: UserListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.UserWhereInput = {
      role: q.role ? { name: q.role } : undefined,
      teamId: q.teamId,
      campusId: q.campusId,
      isActive: q.active,
      ...(q.search
        ? { OR: [{ fullName: { contains: q.search, mode: 'insensitive' } }, { email: { contains: q.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.db.user.findMany({ where, skip, take, orderBy: { fullName: 'asc' }, include: { role: true, skills: true } }),
      this.db.user.count({ where }),
    ]);
    return paginated(items.map((u) => ({ ...toUserDto(u), skills: u.skills })), total, page, pageSize);
  }

  async get(id: string) {
    const u = await this.db.user.findUnique({ where: { id }, include: { role: true, skills: true, team: true } });
    if (!u) throw Errors.notFound('user');
    return { ...toUserDto(u), skills: u.skills, team: u.team };
  }

  async create(actor: AuthUser, dto: CreateUserDto) {
    this.guardRole(actor, dto.role);
    const exists = await this.db.user.findFirst({ where: { email: dto.email } });
    if (exists) throw Errors.emailTaken();
    const { password, role, ...rest } = dto;
    const u = await this.db.user.create({
      data: { ...rest, tenantId: actor.tenantId, roleId: await this.roleId(role), passwordHash: await bcrypt.hash(password, 12) },
      include: { role: true },
    });
    await this.audit.log({ action: 'user.create', entity: 'User', entityId: u.id, after: toUserDto(u) });
    return toUserDto(u);
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    const before = await this.db.user.findUnique({ where: { id }, include: { role: true } });
    if (!before) throw Errors.notFound('user');
    if (before.role.name === 'SUPER_ADMIN' || dto.role === 'SUPER_ADMIN') this.guardRole(actor, 'SUPER_ADMIN');
    const { password, role, ...rest } = dto;
    const data: Prisma.UserUncheckedUpdateInput = { ...rest };
    if (role) data.roleId = await this.roleId(role);
    if (password) data.passwordHash = await bcrypt.hash(password, 12);
    const u = await this.db.user.update({ where: { id }, data, include: { role: true } });
    if (password || dto.isActive === false) {
      // Force re-login everywhere.
      await this.db.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit.log({ action: 'user.update', entity: 'User', entityId: id, before: toUserDto(before), after: toUserDto(u) });
    return toUserDto(u);
  }

  /** Soft delete: deactivate and revoke sessions (tickets keep their history). */
  async deactivate(actor: AuthUser, id: string) {
    if (id === actor.id) throw Errors.forbidden();
    return this.update(actor, id, { isActive: false });
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    const u = await this.db.user.findUnique({ where: { id: userId } });
    if (!u) throw Errors.unauthorized();
    const { currentPassword, newPassword, ...rest } = dto;
    const data: Prisma.UserUncheckedUpdateInput = { ...rest };
    if (newPassword) {
      if (!currentPassword || !(await bcrypt.compare(currentPassword, u.passwordHash))) throw Errors.invalidCredentials();
      data.passwordHash = await bcrypt.hash(newPassword, 12);
    }
    const updated = await this.db.user.update({ where: { id: userId }, data, include: { role: true } });
    await this.audit.log({ action: 'user.update_self', entity: 'User', entityId: userId, after: { ...rest, passwordChanged: !!newPassword } });
    return toUserDto(updated);
  }

  // ── Teams ──
  async listTeams() {
    return this.db.team.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { members: true } } } });
  }
  async getTeam(id: string) {
    const t = await this.db.team.findUnique({
      where: { id },
      include: { members: { select: { id: true, fullName: true, email: true, isActive: true } }, supervisor: { select: { id: true, fullName: true } } },
    });
    if (!t) throw Errors.notFound('record');
    return t;
  }
  async createTeam(dto: CreateTeamDto) {
    const t = await this.db.team.create({ data: { ...dto, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'team.create', entity: 'Team', entityId: t.id, after: t });
    return t;
  }
  async updateTeam(id: string, dto: UpdateTeamDto) {
    const t = await this.db.team.update({ where: { id }, data: dto });
    await this.audit.log({ action: 'team.update', entity: 'Team', entityId: id, after: t });
    return t;
  }
  async deleteTeam(id: string) {
    await this.db.team.delete({ where: { id } });
    await this.audit.log({ action: 'team.delete', entity: 'Team', entityId: id });
  }

  // ── Shifts ──
  async listShifts(q: ShiftListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.ShiftWhereInput = {
      userId: q.userId,
      ...(q.from ? { endsAt: { gt: new Date(q.from) } } : {}),
      ...(q.to ? { startsAt: { lt: new Date(q.to) } } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.shift.findMany({ where, skip, take, orderBy: { startsAt: 'asc' }, include: { user: { select: { id: true, fullName: true } } } }),
      this.db.shift.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async createShift(dto: CreateShiftDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) throw Errors.validation({ endsAt: 'must be after startsAt' });
    await this.requireUser(dto.userId);
    return this.db.shift.create({ data: { userId: dto.userId, startsAt, endsAt, tenantId: RequestCtx.tenantId() } });
  }
  async bulkShifts(dto: BulkShiftDto) {
    const hm = (s: string) => {
      const m = /^(\d{2}):(\d{2})$/.exec(s);
      if (!m) throw Errors.validation({ time: 'expected HH:mm' });
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const start = hm(dto.startTime);
    let end = hm(dto.endTime);
    if (end <= start) end += 24 * 60; // overnight
    const from = new Date(dto.fromDate.slice(0, 10) + 'T00:00:00Z');
    const to = new Date(dto.toDate.slice(0, 10) + 'T00:00:00Z');
    if (to < from || to.getTime() - from.getTime() > 366 * 86400_000) throw Errors.validation({ toDate: 'invalid range' });
    for (const id of dto.userIds) await this.requireUser(id);
    const rows: Prisma.ShiftCreateManyInput[] = [];
    for (let d = from.getTime(); d <= to.getTime(); d += 86400_000) {
      if (dto.weekdays?.length && !dto.weekdays.includes(new Date(d).getUTCDay())) continue;
      for (const userId of dto.userIds) {
        rows.push({ tenantId: RequestCtx.tenantId(), userId, startsAt: new Date(d + start * 60_000), endsAt: new Date(d + end * 60_000) });
      }
    }
    const { count } = await this.db.shift.createMany({ data: rows });
    return { created: count };
  }
  async updateShift(id: string, dto: UpdateShiftDto) {
    return this.db.shift.update({
      where: { id },
      data: { startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined, endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined },
    });
  }
  async deleteShift(id: string) {
    await this.db.shift.delete({ where: { id } });
  }

  // ── Skills ──
  async listSkills(q: SkillListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.TechnicianSkillWhereInput = { userId: q.userId, categoryId: q.categoryId };
    const [items, total] = await Promise.all([
      this.db.technicianSkill.findMany({
        where,
        skip,
        take,
        include: { user: { select: { id: true, fullName: true } }, category: { select: { id: true, code: true, name: true } } },
      }),
      this.db.technicianSkill.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }
  async createSkill(dto: CreateSkillDto) {
    const u = await this.db.user.findUnique({ where: { id: dto.userId }, include: { role: true } });
    if (!u || u.role.name !== 'TECHNICIAN') throw Errors.technicianNotEligible();
    const s = await this.db.technicianSkill.create({ data: { ...dto, level: dto.level ?? 3, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'skill.create', entity: 'TechnicianSkill', entityId: s.id, after: s });
    return s;
  }
  async updateSkill(id: string, dto: UpdateSkillDto) {
    return this.db.technicianSkill.update({ where: { id }, data: { level: dto.level } });
  }
  async deleteSkill(id: string) {
    await this.db.technicianSkill.delete({ where: { id } });
    await this.audit.log({ action: 'skill.delete', entity: 'TechnicianSkill', entityId: id });
  }

  private async requireUser(id: string) {
    if (!(await this.db.user.findUnique({ where: { id }, select: { id: true } }))) throw Errors.notFound('user');
  }
}
