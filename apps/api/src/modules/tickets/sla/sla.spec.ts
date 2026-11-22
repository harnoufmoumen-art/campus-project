import { buildSearchText } from '../search-text';
import { warningAt } from './sla.service';

describe('SLA warning time', () => {
  it('fires at 75% of the resolution window', () => {
    const created = new Date('2026-01-01T08:00:00Z');
    const windowMs = 4 * 3600_000; // 4h
    const due = new Date(created.getTime() + windowMs);
    expect(warningAt(due, windowMs, 75).toISOString()).toBe('2026-01-01T11:00:00.000Z');
  });

  it('shifts with the deadline after an on-hold pause', () => {
    const due = new Date('2026-01-01T13:00:00Z'); // original 12:00 + 1h on hold
    expect(warningAt(due, 4 * 3600_000, 75).toISOString()).toBe('2026-01-01T12:00:00.000Z');
  });
});

describe('ticket search document', () => {
  it('normalizes Arabic and includes every language of location names', () => {
    const s = buildSearchText('تسرّب مياه في القاعة', 'الحنفية مكسورة', [
      { ar: 'دورة مياه', fr: 'Sanitaires', en: 'Restrooms' },
      'B012',
    ]);
    expect(s).toContain('تسرب مياه'); // shadda stripped
    expect(s).toContain('القاعه'); // ة → ه
    expect(s).toContain('sanitaires');
    expect(s).toContain('b012');
  });
});
