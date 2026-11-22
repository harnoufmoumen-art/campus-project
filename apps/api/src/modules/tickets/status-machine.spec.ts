import type { TicketStatus } from '@prisma/client';
import { ACTION_ROLES, ACTION_TARGET, canTransition, checkTransition, TERMINAL_STATUSES, TRANSITIONS } from './status-machine';

const ALL: TicketStatus[] = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'REOPENED', 'CANCELLED', 'DUPLICATE'];

describe('ticket status machine', () => {
  describe('happy path', () => {
    it('walks NEW → ASSIGNED → ACCEPTED → IN_PROGRESS → RESOLVED → CLOSED', () => {
      const path: TicketStatus[] = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
      for (let i = 0; i < path.length - 1; i++) {
        const ctx = path[i + 1] === 'RESOLVED' ? { afterMediaCount: 1, resolutionNote: 'Replaced breaker' } : {};
        expect(checkTransition(path[i], path[i + 1], ctx)).toBeNull();
      }
    });

    it('allows IN_PROGRESS ⇄ ON_HOLD (hold requires a reason)', () => {
      expect(checkTransition('IN_PROGRESS', 'ON_HOLD', { reason: 'waiting for parts' })).toBeNull();
      expect(checkTransition('ON_HOLD', 'IN_PROGRESS')).toBeNull();
      expect(checkTransition('IN_PROGRESS', 'ON_HOLD', {})).toEqual({ code: 'REASON_REQUIRED' });
    });

    it('allows RESOLVED → REOPENED with a reason, then back to work', () => {
      expect(checkTransition('RESOLVED', 'REOPENED', { reason: 'still leaking' })).toBeNull();
      expect(checkTransition('RESOLVED', 'REOPENED', { reason: '  ' })).toEqual({ code: 'REASON_REQUIRED' });
      expect(canTransition('REOPENED', 'IN_PROGRESS')).toBe(true);
      expect(canTransition('REOPENED', 'ASSIGNED')).toBe(true);
    });
  });

  describe('RESOLVED requires AFTER media', () => {
    it('rejects resolving without AFTER media', () => {
      expect(checkTransition('IN_PROGRESS', 'RESOLVED', { afterMediaCount: 0, resolutionNote: 'done' })).toEqual({ code: 'AFTER_MEDIA_REQUIRED' });
      expect(checkTransition('IN_PROGRESS', 'RESOLVED', { resolutionNote: 'done' })).toEqual({ code: 'AFTER_MEDIA_REQUIRED' });
      expect(checkTransition('IN_PROGRESS', 'RESOLVED')).toEqual({ code: 'AFTER_MEDIA_REQUIRED' });
    });

    it('rejects resolving without a note', () => {
      expect(checkTransition('IN_PROGRESS', 'RESOLVED', { afterMediaCount: 2, resolutionNote: '' })).toEqual({ code: 'RESOLUTION_NOTE_REQUIRED' });
    });

    it('only IN_PROGRESS can reach RESOLVED', () => {
      for (const from of ALL.filter((s) => s !== 'IN_PROGRESS')) {
        expect(checkTransition(from, 'RESOLVED', { afterMediaCount: 5, resolutionNote: 'x' })).toEqual({
          code: 'INVALID_TRANSITION',
          from,
          to: 'RESOLVED',
        });
      }
    });
  });

  describe('invalid transitions', () => {
    it.each<[TicketStatus, TicketStatus]>([
      ['NEW', 'IN_PROGRESS'],
      ['NEW', 'ACCEPTED'],
      ['NEW', 'CLOSED'],
      ['ASSIGNED', 'IN_PROGRESS'],
      ['ACCEPTED', 'RESOLVED'],
      ['ON_HOLD', 'RESOLVED'],
      ['RESOLVED', 'IN_PROGRESS'],
      ['RESOLVED', 'CANCELLED'],
      ['CLOSED', 'REOPENED'],
      ['CANCELLED', 'NEW'],
      ['DUPLICATE', 'NEW'],
    ])('%s → %s is rejected', (from, to) => {
      expect(canTransition(from, to)).toBe(false);
      expect(checkTransition(from, to, { afterMediaCount: 1, resolutionNote: 'x', reason: 'x' })?.code).toBe('INVALID_TRANSITION');
    });

    it('terminal states have no outgoing transitions', () => {
      for (const s of TERMINAL_STATUSES) for (const to of ALL) expect(canTransition(s, to)).toBe(false);
    });
  });

  describe('cancel / duplicate', () => {
    it('open tickets can be cancelled with a reason', () => {
      for (const from of ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'REOPENED'] as TicketStatus[]) {
        expect(checkTransition(from, 'CANCELLED', { reason: 'reported by mistake' })).toBeNull();
        expect(checkTransition(from, 'CANCELLED', {})).toEqual({ code: 'REASON_REQUIRED' });
      }
    });
    it('NEW/ASSIGNED/ACCEPTED can be marked duplicate', () => {
      expect(canTransition('NEW', 'DUPLICATE')).toBe(true);
      expect(canTransition('ASSIGNED', 'DUPLICATE')).toBe(true);
      expect(canTransition('ACCEPTED', 'DUPLICATE')).toBe(true);
    });
  });

  describe('reassignment and decline', () => {
    it('ASSIGNED → ASSIGNED (reassign) and ASSIGNED → NEW (declined, nobody available)', () => {
      expect(canTransition('ASSIGNED', 'ASSIGNED')).toBe(true);
      expect(canTransition('ASSIGNED', 'NEW')).toBe(true);
    });
  });

  describe('tables are consistent', () => {
    it('every status has an entry', () => {
      expect(Object.keys(TRANSITIONS).sort()).toEqual([...ALL].sort());
    });
    it('every action target is reachable from some status', () => {
      for (const to of Object.values(ACTION_TARGET)) {
        expect(ALL.some((from) => canTransition(from, to))).toBe(true);
      }
    });
    it('auto-close is system-only', () => {
      expect(ACTION_ROLES.autoClose).toEqual(['system']);
    });
    it('reporters cannot resolve or assign', () => {
      expect(ACTION_ROLES.resolve).not.toContain('REPORTER');
      expect(ACTION_ROLES.assign).not.toContain('REPORTER');
    });
  });
});
