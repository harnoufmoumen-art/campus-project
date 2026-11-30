import { AssignmentCandidate, AssignmentTarget, eligibleCandidates, pickTechnician, rankCandidates } from './auto-assign';

const ELEC = 'cat-electrical';
const PLUMB = 'cat-plumbing';
const target: AssignmentTarget = { categoryId: ELEC, campusId: 'campus-1', buildingId: 'bldg-A' };

const tech = (over: Partial<AssignmentCandidate> & { id: string }): AssignmentCandidate => ({
  isActive: true,
  role: 'TECHNICIAN',
  campusId: 'campus-1',
  primaryBuildingId: null,
  skills: { [ELEC]: 3 },
  onShift: true,
  openWorkload: 0,
  ...over,
});

describe('auto-assignment', () => {
  describe('eligibility', () => {
    it('requires the category skill', () => {
      const r = eligibleCandidates(target, [tech({ id: 'a', skills: { [PLUMB]: 5 } }), tech({ id: 'b' })]);
      expect(r.map((x) => x.candidate.id)).toEqual(['b']);
    });

    it('requires matching campus (null campus = any)', () => {
      const r = eligibleCandidates(target, [
        tech({ id: 'other', campusId: 'campus-2' }),
        tech({ id: 'any', campusId: null }),
        tech({ id: 'same' }),
      ]);
      expect(r.map((x) => x.candidate.id).sort()).toEqual(['any', 'same']);
    });

    it('prefers technicians on shift, even with a higher workload', () => {
      const off = tech({ id: 'off', onShift: false, openWorkload: 0 });
      const on = tech({ id: 'on', onShift: true, openWorkload: 5 });
      expect(pickTechnician(target, [off, on])?.id).toBe('on');
    });

    it('falls back to an off-shift technician when nobody is on shift', () => {
      expect(pickTechnician(target, [tech({ id: 'off', onShift: false })])?.id).toBe('off');
    });

    it('excludes inactive users and non-technicians', () => {
      expect(
        pickTechnician(target, [tech({ id: 'inactive', isActive: false }), tech({ id: 'sup', role: 'SUPERVISOR' })]),
      ).toBeNull();
    });
  });

  describe('ranking', () => {
    it('prefers the lowest workload', () => {
      const best = pickTechnician(target, [
        tech({ id: 'busy', openWorkload: 5, primaryBuildingId: 'bldg-A', skills: { [ELEC]: 5 } }),
        tech({ id: 'free', openWorkload: 1 }),
      ]);
      expect(best?.id).toBe('free');
    });

    it('breaks workload ties by building affinity, then skill level', () => {
      const ranked = rankCandidates(target, [
        tech({ id: 'expert-elsewhere', skills: { [ELEC]: 5 }, primaryBuildingId: 'bldg-B' }),
        tech({ id: 'junior-here', skills: { [ELEC]: 1 }, primaryBuildingId: 'bldg-A' }),
        tech({ id: 'mid-elsewhere', skills: { [ELEC]: 3 } }),
      ]);
      expect(ranked.map((r) => r.candidate.id)).toEqual(['junior-here', 'expert-elsewhere', 'mid-elsewhere']);
    });

    it('is deterministic on full ties', () => {
      const a = pickTechnician(target, [tech({ id: 'b' }), tech({ id: 'a' })]);
      const b = pickTechnician(target, [tech({ id: 'a' }), tech({ id: 'b' })]);
      expect(a?.id).toBe('a');
      expect(b?.id).toBe('a');
    });

    it('ignores building affinity when the ticket has no building', () => {
      const best = pickTechnician({ ...target, buildingId: null }, [
        tech({ id: 'x', primaryBuildingId: null, skills: { [ELEC]: 2 } }),
        tech({ id: 'y', primaryBuildingId: 'bldg-A', skills: { [ELEC]: 4 } }),
      ]);
      expect(best?.id).toBe('y'); // skill level decides
    });
  });

  describe('fallback / decline flow', () => {
    it('returns null when nobody qualifies (caller notifies supervisors)', () => {
      expect(pickTechnician(target, [])).toBeNull();
    });

    it('skips technicians who already declined', () => {
      const candidates = [tech({ id: 'first' }), tech({ id: 'second', openWorkload: 2 })];
      expect(pickTechnician(target, candidates)?.id).toBe('first');
      expect(pickTechnician(target, candidates, ['first'])?.id).toBe('second');
      expect(pickTechnician(target, candidates, ['first', 'second'])).toBeNull();
    });
  });
});
