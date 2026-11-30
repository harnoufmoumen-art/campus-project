/**
 * Auto-assignment ranking — pure function, unit-tested (auto-assign.spec.ts).
 *
 * Eligibility (all required):
 *   1. active TECHNICIAN
 *   2. has a skill for the ticket's category
 *   3. location: home campus matches the ticket's campus (or technician has no home campus)
 * Ranking:
 *   1. currently on shift (off-shift technicians are a fallback, so a report filed at
 *      night or before shifts are set up still reaches someone instead of waiting)
 *   2. lowest open workload
 *   3. same primary building as the ticket
 *   4. higher skill level
 *   5. stable tie-break by id
 */
export interface AssignmentCandidate {
  id: string;
  isActive: boolean;
  role: string;
  campusId: string | null;
  primaryBuildingId: string | null;
  /** categoryId → level (1..5) */
  skills: Record<string, number>;
  onShift: boolean;
  openWorkload: number;
}

export interface AssignmentTarget {
  categoryId: string;
  campusId: string;
  buildingId: string | null;
}

export interface RankedCandidate {
  candidate: AssignmentCandidate;
  skillLevel: number;
  sameBuilding: boolean;
}

export function eligibleCandidates(target: AssignmentTarget, candidates: AssignmentCandidate[]): RankedCandidate[] {
  return candidates
    .filter(
      (c) =>
        c.isActive &&
        c.role === 'TECHNICIAN' &&
        c.skills[target.categoryId] !== undefined &&
        (c.campusId === null || c.campusId === target.campusId),
    )
    .map((c) => ({
      candidate: c,
      skillLevel: c.skills[target.categoryId],
      sameBuilding: !!target.buildingId && c.primaryBuildingId === target.buildingId,
    }));
}

export function rankCandidates(target: AssignmentTarget, candidates: AssignmentCandidate[]): RankedCandidate[] {
  return eligibleCandidates(target, candidates).sort(
    (a, b) =>
      Number(b.candidate.onShift) - Number(a.candidate.onShift) ||
      a.candidate.openWorkload - b.candidate.openWorkload ||
      Number(b.sameBuilding) - Number(a.sameBuilding) ||
      b.skillLevel - a.skillLevel ||
      a.candidate.id.localeCompare(b.candidate.id),
  );
}

/** Best technician, or null → fall back to notifying supervisors for manual assignment. */
export function pickTechnician(
  target: AssignmentTarget,
  candidates: AssignmentCandidate[],
  exclude: string[] = [],
): AssignmentCandidate | null {
  const ranked = rankCandidates(
    target,
    candidates.filter((c) => !exclude.includes(c.id)),
  );
  return ranked[0]?.candidate ?? null;
}
