import { makeFormatter } from './format';

jest.mock('./auth', () => ({ useAuth: () => ({ user: null }) }));

describe('makeFormatter', () => {
  it('renders Eastern Arabic digits when requested', () => {
    const f = makeFormatter('ar', 'ARAB', 'GREGORIAN');
    expect(f.ref(1042)).toBe('١٠٤٢');
    expect(f.clock(65_000)).toBe('٠١:٠٥');
  });
  it('keeps Western digits otherwise', () => {
    const f = makeFormatter('fr', 'LATN', 'GREGORIAN');
    expect(f.ref(1042)).toBe('1042');
    expect(f.clock(3_725_000)).toBe('1:02:05');
  });
  it('never throws for the Hijri calendar (falls back to Gregorian if unsupported)', () => {
    const f = makeFormatter('ar', 'LATN', 'HIJRI');
    expect(typeof f.date('2026-03-01T10:00:00Z')).toBe('string');
  });
});
