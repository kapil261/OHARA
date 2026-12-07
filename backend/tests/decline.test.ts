import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  gameSession: { findMany: vi.fn() },
  baseline: { findMany: vi.fn() },
  alert: { findFirst: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));
const alerts = vi.hoisted(() => ({ raiseAlert: vi.fn() }));
vi.mock('../src/modules/alerts/service.js', () => alerts);

const { checkDecline } = await import('../src/modules/games/service.js');

const baseline = [
  { metric: 'accuracy', median: 0.85, ewma: 0.84, std: 0.04, sampleSize: 20, computedAt: new Date() },
  { metric: 'responseTimeMs', median: 1500, ewma: 1520, std: 200, sampleSize: 20, computedAt: new Date() },
];
const sessions = (accuracy: number, responseTimeMs = 1500, gameId = 'memory-match') =>
  Array.from({ length: 5 }, (_, i) => ({ gameId, accuracy, responseTimeMs, playedAt: new Date(Date.now() - i * 3_600_000) }));
const history = (gameId: string, accuracy: number, responseTimeMs: number, n = 12) =>
  Array.from({ length: n }, (_, i) => ({ gameId, accuracy, responseTimeMs, playedAt: new Date(Date.now() - (20 - i * 0.5) * 86_400_000) }));
const HISTORY = history('memory-match', 0.85, 1500);

/** The 4-week history query is ascending; the "latest sessions" query is descending. */
function play(recent: unknown[], hist: unknown[] = HISTORY) {
  db.gameSession.findMany.mockImplementation(async (q: { orderBy: { playedAt: string } }) =>
    q.orderBy.playedAt === 'asc' ? [...hist, ...recent].sort((a, b) => (a as { playedAt: Date }).playedAt.getTime() - (b as { playedAt: Date }).playedAt.getTime()) : recent,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  db.baseline.findMany.mockResolvedValue(baseline);
  db.alert.findFirst.mockResolvedValue(null);
});

describe('checkDecline', () => {
  it('sends the stored personal baseline to the AI service and uses its answer', async () => {
    play(sessions(0.84));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ decline: true, score: 3.1, reason: 'Accuracy dropping' }), { status: 200 }),
    );
    const res = await checkDecline('p1');
    expect(res).toMatchObject({ decline: true, reason: 'Accuracy dropping' });
    const body = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(body.baseline).toEqual({
      accuracy: { median: 0.85, ewma: 0.84, std: 0.04, count: 20 },
      responseTimeMs: { median: 1500, ewma: 1520, std: 200, count: 20 },
    });
    expect(body.sessions).toHaveLength(5);
    expect(alerts.raiseAlert).toHaveBeenCalledWith(expect.objectContaining({ type: 'DECLINE', severity: 'WARN' }));
  });

  it('falls back to local detection and still raises the alert when the AI service is down', async () => {
    play(sessions(0.5));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));
    const res = await checkDecline('p1');
    expect(res.decline).toBe(true);
    expect(res.reason).toMatch(/Accuracy 50% vs usual 85%/);
    expect(alerts.raiseAlert).toHaveBeenCalledTimes(1);
  });

  it('falls back locally when the AI service returns an error status', async () => {
    play(sessions(0.85));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('boom', { status: 500 }));
    const res = await checkDecline('p1');
    expect(res).toMatchObject({ decline: false, reason: 'Within usual range' });
    expect(alerts.raiseAlert).not.toHaveBeenCalled();
  });

  it('does not raise a second DECLINE alert within 24 hours', async () => {
    play(sessions(0.5));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
    db.alert.findFirst.mockResolvedValue({ id: 'a1', type: 'DECLINE' });
    const res = await checkDecline('p1');
    expect(res.decline).toBe(true);
    expect(alerts.raiseAlert).not.toHaveBeenCalled();
  });

  it('never flags a decline locally before a baseline exists', async () => {
    play(sessions(0.1));
    db.baseline.findMany.mockResolvedValue([]);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
    const res = await checkDecline('p1');
    expect(res.decline).toBe(false);
    expect(alerts.raiseAlert).not.toHaveBeenCalled();
  });

  it('does not alert on a mild change the AI service marks for monitoring only', async () => {
    play(sessions(0.78));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ decline: true, flagged: false, severity: 'mild', metric: 'accuracy', score: -1.7 }), { status: 200 }),
    );
    const res = await checkDecline('p1');
    expect(res).toMatchObject({ decline: true, flagged: false });
    expect(alerts.raiseAlert).not.toHaveBeenCalled();
  });

  it('writes the alert in plain words when the AI service flags a decline', async () => {
    play(sessions(0.6));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ decline: true, flagged: true, severity: 'moderate', metric: 'accuracy', reason: "Metric 'accuracy' recent mean is 0.600 vs baseline EWMA 0.840 (z=-6.0)." }), { status: 200 }),
    );
    await checkDecline('p1');
    const detail = alerts.raiseAlert.mock.calls[0]![0].detail as string;
    expect(detail).toMatch(/^Accuracy 60% vs usual 85%/);
    expect(detail).not.toContain('EWMA');
  });

  describe('each game is compared with its own usual', () => {
    // Memory Match is quick (1.5 s), My Day is naturally slow (3 s) and a little harder.
    const MIXED = [...history('memory-match', 0.85, 1500), ...history('my-day', 0.75, 3000)];
    const mixedBaseline = [
      { metric: 'accuracy', median: 0.8, ewma: 0.8, std: 0.04, sampleSize: 24, computedAt: new Date() },
      { metric: 'responseTimeMs', median: 2250, ewma: 2250, std: 200, sampleSize: 24, computedAt: new Date() },
    ];

    beforeEach(() => {
      db.baseline.findMany.mockResolvedValue(mixedBaseline);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
    });

    it('does not flag a day spent on a slower game', async () => {
      play(sessions(0.75, 3000, 'my-day'), MIXED);
      const res = await checkDecline('p1');
      expect(res.decline).toBe(false);
      expect(alerts.raiseAlert).not.toHaveBeenCalled();
    });

    it('still flags a real slowdown within one game', async () => {
      play(sessions(0.75, 4800, 'my-day'), MIXED);
      const res = await checkDecline('p1');
      expect(res.decline).toBe(true);
      expect(res.reason).toMatch(/^Answers 3\.6s vs usual 2\.3s/);
      expect(alerts.raiseAlert.mock.calls[0]![0].detail).toContain('each game compared with its own usual');
    });

    it('leaves out a game that has no usual yet', async () => {
      play(sessions(0.3, 9000, 'sounds-of-home'), MIXED);
      const res = await checkDecline('p1');
      expect(res.decline).toBe(false);
      expect(alerts.raiseAlert).not.toHaveBeenCalled();
    });
  });
});
