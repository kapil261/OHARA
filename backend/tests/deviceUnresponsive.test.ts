import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  device: { findMany: vi.fn() },
  alert: { findFirst: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));
const raiseAlert = vi.hoisted(() => vi.fn());
vi.mock('../src/modules/alerts/service.js', () => ({ raiseAlert }));

const { deviceUnresponsiveTick, isWakingTime } = await import('../src/jobs/deviceUnresponsive.js');

// 11:00 and 23:30 in India (UTC+5:30).
const DAY = new Date('2026-12-07T05:30:00Z');
const NIGHT = new Date('2026-12-07T18:00:00Z');
const minutesBefore = (d: Date, m: number) => new Date(d.getTime() - m * 60_000);
const device = (lastSeenAt: Date) => ({ id: 'd1', patientId: 'p1', label: "Bina's phone", lastSeenAt, patient: { displayName: 'Bina', timezone: 'Asia/Kolkata' } });

beforeEach(() => {
  vi.resetAllMocks();
  db.alert.findFirst.mockResolvedValue(null);
});

describe('not-responding alert (40 minutes)', () => {
  it('knows waking hours in the patient time zone', () => {
    expect(isWakingTime(DAY, 'Asia/Kolkata')).toBe(true);
    expect(isWakingTime(NIGHT, 'Asia/Kolkata')).toBe(false);
  });

  it('only looks at phones silent for 40+ minutes, never the admin view device', async () => {
    db.device.findMany.mockResolvedValue([]);
    await deviceUnresponsiveTick(DAY);
    const where = db.device.findMany.mock.calls[0]![0].where;
    expect(where.lastSeenAt.lte).toEqual(minutesBefore(DAY, 40));
    expect(where.NOT).toEqual({ label: 'Admin view' });
    expect(where.revokedAt).toBeNull();
  });

  it('alerts the care team (with email) for a phone silent 45 minutes in the day', async () => {
    db.device.findMany.mockResolvedValue([device(minutesBefore(DAY, 45))]);
    const r = await deviceUnresponsiveTick(DAY);
    expect(r.raised).toBe(1);
    expect(raiseAlert).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'p1', type: 'INACTIVITY', title: 'Not responding for 45 minutes', deviceId: 'd1' }),
      { email: true },
    );
  });

  it('alerts only once per offline spell', async () => {
    const seen = minutesBefore(DAY, 60);
    db.device.findMany.mockResolvedValue([device(seen)]);
    db.alert.findFirst.mockResolvedValue({ id: 'a1' });
    const r = await deviceUnresponsiveTick(DAY);
    expect(r.raised).toBe(0);
    expect(db.alert.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ deviceId: 'd1', createdAt: { gte: seen } }) }));
    expect(raiseAlert).not.toHaveBeenCalled();
  });

  it('stays quiet at night', async () => {
    db.device.findMany.mockResolvedValue([device(minutesBefore(NIGHT, 90))]);
    const r = await deviceUnresponsiveTick(NIGHT);
    expect(r.raised).toBe(0);
    expect(raiseAlert).not.toHaveBeenCalled();
  });
});
