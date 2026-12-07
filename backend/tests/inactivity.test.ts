import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  patient: { findMany: vi.fn() },
  gameSession: { findFirst: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  reminderEvent: { findFirst: vi.fn() },
  alert: { findFirst: vi.fn() },
  baseline: { findUnique: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));
const alerts = vi.hoisted(() => ({ raiseAlert: vi.fn() }));
vi.mock('../src/modules/alerts/service.js', () => alerts);

const { inactivityTick, dailyActivityTick } = await import('../src/jobs/inactivity.js');

const TZ = 'Asia/Kolkata';
// 2026-12-06 15:00 IST = 09:30 UTC
const AT_3PM = new Date('2026-12-06T09:30:00Z');
const ist = (hhmm: string, day = '2026-12-06') => new Date(`${day}T${hhmm}:00+05:30`);

beforeEach(() => {
  vi.resetAllMocks();
  db.patient.findMany.mockResolvedValue([{ id: 'p1', displayName: 'Bina', timezone: TZ }]);
  db.gameSession.findFirst.mockResolvedValue(null);
  db.reminderEvent.findFirst.mockResolvedValue(null);
  db.alert.findFirst.mockResolvedValue(null);
});

describe('inactivityTick', () => {
  it('alerts the care team (push + email) after 6 waking hours with no activity', async () => {
    db.gameSession.findFirst.mockResolvedValue({ playedAt: ist('08:40') });
    const r = await inactivityTick(AT_3PM);
    expect(r.raised).toBe(1);
    const [alert, opts] = alerts.raiseAlert.mock.calls[0]!;
    expect(alert).toMatchObject({ patientId: 'p1', type: 'INACTIVITY', severity: 'WARN', title: 'No activity since 8:40 AM' });
    expect(alert.detail).toContain('6 hours');
    expect(opts).toEqual({ email: true });
  });

  it('counts a reminder answer as activity', async () => {
    db.gameSession.findFirst.mockResolvedValue({ playedAt: ist('08:40') });
    db.reminderEvent.findFirst.mockResolvedValue({ at: ist('13:00') });
    expect((await inactivityTick(AT_3PM)).raised).toBe(0);
  });

  it('measures from the start of the waking day, not from last night', async () => {
    db.gameSession.findFirst.mockResolvedValue({ playedAt: ist('20:30', '2026-12-05') });
    // 07:00 -> 12:00 is only 5 hours.
    expect((await inactivityTick(ist('12:00'))).raised).toBe(0);
    const r = await inactivityTick(ist('13:30'));
    expect(r.raised).toBe(1);
    expect(alerts.raiseAlert.mock.calls[0]![0].title).toBe('No activity yet today');
  });

  it('stays quiet at night and raises at most one alert per day', async () => {
    expect((await inactivityTick(ist('22:30'))).raised).toBe(0);
    db.alert.findFirst.mockResolvedValue({ id: 'already' });
    expect((await inactivityTick(AT_3PM)).raised).toBe(0);
    expect(alerts.raiseAlert).not.toHaveBeenCalled();
  });
});

describe('dailyActivityTick', () => {
  const NIGHT = ist('21:45');

  it('warns when no games were played for 3 days', async () => {
    db.gameSession.findFirst.mockResolvedValue({ playedAt: ist('10:00', '2026-11-20') });
    db.gameSession.count.mockResolvedValue(0);
    const r = await dailyActivityTick(NIGHT);
    expect(r.raised).toBe(1);
    expect(alerts.raiseAlert.mock.calls[0]![0]).toMatchObject({ severity: 'WARN', title: 'No brain games for 3 days' });
  });

  it('notes a day well below the personal usual', async () => {
    db.gameSession.findFirst.mockResolvedValue({ playedAt: ist('10:00', '2026-11-20') });
    db.gameSession.count.mockResolvedValue(2);
    db.baseline.findUnique.mockResolvedValue({ median: 16, sampleSize: 20 });
    db.gameSession.findMany.mockResolvedValue([{ durationMs: 4 * 60_000 }]);
    const r = await dailyActivityTick(NIGHT);
    expect(r.raised).toBe(1);
    expect(alerts.raiseAlert.mock.calls[0]![0]).toMatchObject({ severity: 'INFO', title: 'Less active today' });
  });

  it('does nothing on a normal day or before a baseline exists', async () => {
    db.gameSession.findFirst.mockResolvedValue({ playedAt: ist('10:00', '2026-11-20') });
    db.gameSession.count.mockResolvedValue(2);
    db.baseline.findUnique.mockResolvedValue({ median: 16, sampleSize: 20 });
    db.gameSession.findMany.mockResolvedValue([{ durationMs: 12 * 60_000 }]);
    expect((await dailyActivityTick(NIGHT)).raised).toBe(0);
    db.baseline.findUnique.mockResolvedValue({ median: 16, sampleSize: 3 });
    db.gameSession.findMany.mockResolvedValue([]);
    expect((await dailyActivityTick(NIGHT)).raised).toBe(0);
  });
});
