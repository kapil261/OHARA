import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  patient: { findMany: vi.fn() },
  reminderOccurrence: { updateMany: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  alert: { findFirst: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));
const push = vi.hoisted(() => ({ pushTo: vi.fn() }));
vi.mock('../src/integrations/webpush.js', () => push);
const alerts = vi.hoisted(() => ({ raiseAlert: vi.fn() }));
vi.mock('../src/modules/alerts/service.js', () => alerts);
vi.mock('../src/lib/notify.js', () => ({ emailTeam: vi.fn(async () => 0), smsTeam: vi.fn(async () => 0) }));
vi.mock('../src/modules/common.js', () => ({ notifiableTeam: vi.fn(async () => ({ phones: [], emails: [] })) }));
vi.mock('../src/modules/reminders/service.js', () => ({ ensureOccurrences: vi.fn(), todayFor: () => '2026-12-06' }));

const { reminderTick } = await import('../src/jobs/reminders.js');

const NOW = new Date('2026-12-06T10:00:00Z');
const minAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
const occ = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  reminderId: 'r1',
  patientId: 'p1',
  date: '2026-12-06',
  caregiverNotifiedAt: null,
  reminder: { title: 'Evening medicine', detail: 'One tablet', time: '15:00', kind: 'MEDICINE', alertIfMissed: true },
  patient: { displayName: 'Bina', devices: [{ id: 'd1' }] },
  ...over,
});

/** findMany is called in order: due, repeat, overdue, sms, email. */
const queries = (rows: { due?: unknown[]; repeat?: unknown[]; overdue?: unknown[] }) => {
  db.reminderOccurrence.findMany
    .mockResolvedValueOnce(rows.due ?? [])
    .mockResolvedValueOnce(rows.repeat ?? [])
    .mockResolvedValueOnce(rows.overdue ?? [])
    .mockResolvedValue([]);
};

beforeEach(() => {
  vi.resetAllMocks();
  db.patient.findMany.mockResolvedValue([{ id: 'p1', timezone: 'Asia/Kolkata', displayName: 'Bina' }]);
});

describe('reminder alarm', () => {
  it('rings again every 5 minutes, for 3 hours, also after the reminder is marked missed', async () => {
    queries({});
    await reminderTick(NOW);
    const repeatWhere = db.reminderOccurrence.findMany.mock.calls[1]![0].where;
    expect(repeatWhere.status).toEqual({ in: ['PENDING', 'MISSED'] });
    expect(repeatWhere.OR).toEqual([{ repeatedAt: null, notifiedAt: { lte: minAgo(5) } }, { repeatedAt: { lte: minAgo(5) } }]);
    expect(repeatWhere.dueAt).toEqual({ gt: minAgo(180) });
  });

  it('pushes the ring and records when it rang', async () => {
    queries({ repeat: [occ()] });
    const r = await reminderTick(NOW);
    expect(r.repeated).toBe(1);
    expect(push.pushTo).toHaveBeenCalledWith({ deviceIds: ['d1'] }, expect.objectContaining({ title: 'Evening medicine', tag: 'rem-o1' }));
    expect(db.reminderOccurrence.update).toHaveBeenCalledWith({ where: { id: 'o1' }, data: { repeatedAt: NOW } });
  });

  it('does not move the due time when a snooze ends, so snoozing cannot hide a missed dose', async () => {
    queries({});
    await reminderTick(NOW);
    expect(db.reminderOccurrence.updateMany).toHaveBeenCalledWith({
      where: { status: 'SNOOZED', snoozedUntil: { lte: NOW } },
      data: { status: 'PENDING', notifiedAt: null, repeatedAt: null },
    });
  });

  it('alerts the family once per missed reminder', async () => {
    queries({ overdue: [occ()] });
    expect((await reminderTick(NOW)).alerted).toBe(1);
    queries({ overdue: [occ({ caregiverNotifiedAt: minAgo(20) })] });
    expect((await reminderTick(NOW)).alerted).toBe(0);
    expect(alerts.raiseAlert).toHaveBeenCalledTimes(1);
  });
});
