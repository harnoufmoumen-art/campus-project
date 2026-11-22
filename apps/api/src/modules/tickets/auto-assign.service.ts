import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AssignmentCandidate, AssignmentTarget, pickTechnician } from './auto-assign';
import { OPEN_STATUSES } from './status-machine';

/** Loads technician data for the current tenant and delegates ranking to the pure `pickTechnician`. */
@Injectable()
export class AutoAssignService {
  constructor(private readonly prisma: PrismaService) {}

  async loadCandidates(categoryId: string, now = new Date()): Promise<AssignmentCandidate[]> {
    const techs = await this.prisma.db.user.findMany({
      where: { isActive: true, role: { name: 'TECHNICIAN' }, skills: { some: { categoryId } } },
      select: {
        id: true,
        isActive: true,
        campusId: true,
        primaryBuildingId: true,
        skills: { select: { categoryId: true, level: true } },
        shifts: { where: { startsAt: { lte: now }, endsAt: { gt: now } }, select: { id: true }, take: 1 },
      },
    });
    if (!techs.length) return [];

    const workloads = await this.prisma.db.ticket.groupBy({
      by: ['assigneeId'],
      where: { assigneeId: { in: techs.map((t) => t.id) }, status: { in: [...OPEN_STATUSES] } },
      _count: { _all: true },
    });
    const load = new Map(workloads.map((w) => [w.assigneeId, w._count._all]));

    return techs.map((t) => ({
      id: t.id,
      isActive: t.isActive,
      role: 'TECHNICIAN',
      campusId: t.campusId,
      primaryBuildingId: t.primaryBuildingId,
      skills: Object.fromEntries(t.skills.map((s) => [s.categoryId, s.level])),
      onShift: t.shifts.length > 0,
      openWorkload: load.get(t.id) ?? 0,
    }));
  }

  async findBest(target: AssignmentTarget, exclude: string[] = []) {
    return pickTechnician(target, await this.loadCandidates(target.categoryId), exclude);
  }
}
