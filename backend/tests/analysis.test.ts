import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  patient: { findUnique: vi.fn() },
  gameSession: { findMany: vi.fn(), findFirst: vi.fn() },
  reminderOccurrence: { findMany: vi.fn() },
  reminderEvent: { findFirst: vi.fn() },
  alert: { findFirst: vi.fn() },
  baseline: { findUnique: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));

const { analysisFor } = await import('../src/modules/analysis/service.js');

const NOW = new Date('2026-12-06T09:30:00Z'); // 3:00 PM IST

beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  db.patient.findUnique.mockResolvedValue({ displayName: 'Bina', timezone: 'Asia/Kolkata' });
  db.gameSession.findMany.mockResolvedValue([
    { gameId: 'my-day', level: 2, accuracy: 0.8, responseTimeMs: 7000, hintsUsed: 1, rounds: 6, durationMs: 300_000, playedAt: new Date('2026-12-06T04:00:00Z') },
  ]);
  db.reminderOccurrence.findMany.mockResolvedValue([
    {
      date: '2026-12-06',
      status: 'DONE',
      dueAt: new Date('2026-12-06T02:30:00Z'),
      completedAt: new Date('2026-12-06T02:42:00Z'),
      reminder: { title: 'Morning medicine', kind: 'MEDICINE' },
    },
  ]);
  db.gameSession.findFirst.mockResolvedValue({ playedAt: new Date('2026-12-06T04:00:00Z') });
  db.reminderEvent.findFirst.mockResolvedValue(null);
  db.alert.findFirst.mockResolvedValue(null);
  db.baseline.findUnique.mockResolvedValue({ median: 14, sampleSize: 20 });
});

describe('analysisFor', () => {
  it('sends local dates and minutes to the AI service and returns its analysis', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ games: [], strengths: ['x'] }), { status: 200 }));
    const res = await analysisFor('p1', 7, NOW);
    expect(res).toMatchObject({ available: true, strengths: ['x'], lastActivity: { date: '2026-12-06', time: '9:30 AM' } });

    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toBe('http://ml.test/analysis');
    const body = JSON.parse(init!.body as string);
    expect(body.today).toBe('2026-12-06');
    expect(body.nowMinute).toBe(15 * 60);
    expect(body.dates).toHaveLength(7);
    expect(body.sessions[0]).toMatchObject({ gameId: 'my-day', date: '2026-12-06', minute: 9 * 60 + 30 });
    expect(body.reminders[0]).toMatchObject({ dueMinute: 8 * 60, doneMinute: 8 * 60 + 12, delayMinutes: 12, kind: 'MEDICINE' });
    expect(body.minutesSinceLastActivity).toBe(330);
    expect(body.activityBaselineMinutes).toBe(14);
    expect(body.wakeStartMinute).toBe(7 * 60);
  });

  it('reports the AI service as unavailable but still gives the last activity', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
    const res = await analysisFor('p1', 7, NOW);
    expect(res).toMatchObject({ available: false, minutesSinceLastActivity: 330, lastActivity: { time: '9:30 AM' } });
  });

  it('does not use an activity baseline built from too few days', async () => {
    db.baseline.findUnique.mockResolvedValue({ median: 14, sampleSize: 3 });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    await analysisFor('p1', 7, NOW);
    expect(JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string).activityBaselineMinutes).toBeNull();
  });
});
