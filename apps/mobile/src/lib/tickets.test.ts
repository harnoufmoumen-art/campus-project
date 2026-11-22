import { parseRoomQr, sortTasks, workElapsedMs } from './tickets';
import { detectDir, isolate } from './bidi';
import { backoffMs, isRetryable } from './outbox/types';

const task = (severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL', due: string | null, created = '2026-01-01T08:00:00Z') => ({
  severity,
  resolutionDueAt: due,
  createdAt: created,
});

describe('sortTasks', () => {
  it('orders by severity, then nearest SLA deadline, no-SLA last', () => {
    const sorted = sortTasks([
      task('LOW', '2026-01-01T09:00:00Z'),
      task('HIGH', null),
      task('HIGH', '2026-01-01T12:00:00Z'),
      task('CRITICAL', '2026-01-02T12:00:00Z'),
      task('HIGH', '2026-01-01T10:00:00Z'),
    ]);
    expect(sorted.map((x) => `${x.severity}:${x.resolutionDueAt ?? '-'}`)).toEqual([
      'CRITICAL:2026-01-02T12:00:00Z',
      'HIGH:2026-01-01T10:00:00Z',
      'HIGH:2026-01-01T12:00:00Z',
      'HIGH:-',
      'LOW:2026-01-01T09:00:00Z',
    ]);
  });
});

describe('parseRoomQr', () => {
  it('reads label URLs and bare codes', () => {
    expect(parseRoomQr('https://maintenance.example.edu/r/RAB12CD34EF')).toBe('RAB12CD34EF');
    expect(parseRoomQr('http://localhost:3001/r/rxyz12345/')).toBe('RXYZ12345');
    expect(parseRoomQr('RQWERTY123')).toBe('RQWERTY123');
  });
  it('rejects other QR codes', () => {
    expect(parseRoomQr('https://example.com/menu')).toBeNull();
    expect(parseRoomQr('WIFI:S:campus;T:WPA;P:secret;;')).toBeNull();
  });
});

describe('workElapsedMs', () => {
  const start = '2026-01-01T08:00:00Z';
  it('counts from startedAt', () => {
    expect(workElapsedMs({ startedAt: start, status: 'IN_PROGRESS' }, Date.parse('2026-01-01T08:30:00Z'))).toBe(30 * 60_000);
  });
  it('freezes while on hold', () => {
    expect(workElapsedMs({ startedAt: start, slaPausedAt: '2026-01-01T08:10:00Z', status: 'ON_HOLD' }, Date.parse('2026-01-01T09:00:00Z'))).toBe(10 * 60_000);
  });
  it('is null before work starts', () => {
    expect(workElapsedMs({ startedAt: null, status: 'ASSIGNED' })).toBeNull();
  });
});

describe('outbox retry policy', () => {
  it('backs off exponentially with a cap', () => {
    expect(backoffMs(1)).toBe(5_000);
    expect(backoffMs(3)).toBe(20_000);
    expect(backoffMs(20)).toBe(15 * 60_000);
  });
  it('retries transport/5xx errors but not validation errors', () => {
    expect(isRetryable(new TypeError('Network request failed'))).toBe(true);
    expect(isRetryable({ statusCode: 503 })).toBe(true);
    expect(isRetryable({ statusCode: 429 })).toBe(true);
    expect(isRetryable({ statusCode: 422 })).toBe(false);
    expect(isRetryable({ statusCode: 403 })).toBe(false);
  });
});

describe('bidi helpers', () => {
  it('detects direction from the first strong character', () => {
    expect(detectDir('  123 تسرب مياه')).toBe('rtl');
    expect(detectDir('Fuite d’eau')).toBe('ltr');
    expect(detectDir('42')).toBeNull();
  });
  it('isolates mixed text', () => {
    expect(isolate('B204')).toBe('\u2068B204\u2069');
    expect(isolate(null)).toBe('');
  });
});
