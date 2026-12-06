import type { GameSession } from '@prisma/client';
import { mlDecline, mlDifficulty } from '../../integrations/mlClient.js';
import { prisma } from '../../lib/prisma.js';
import { computeBaseline, detectDeclineLocally, MIN_BASELINE_SAMPLES, nextLevelLocally } from '../../utils/baseline.js';
import { gameNorms, normalise } from '../../utils/gameNorms.js';
import { addDays, localDate } from '../../utils/time.js';
import { raiseAlert } from '../alerts/service.js';

export const GAME_IDS = ['memory-match', 'who-is-this', 'my-day', 'sounds-of-home'] as const;

const BASELINE_WINDOW_DAYS = 28;
const RECENT_SESSIONS = 5;
const DECLINE_COOLDOWN_MS = 24 * 3_600_000;
// Days of history needed before "usual minutes per day" is shown as a personal baseline.
const MIN_ACTIVITY_DAYS = 7;

export const sessionDto = (s: GameSession) => ({
  id: s.id,
  gameId: s.gameId,
  level: s.level,
  accuracy: s.accuracy,
  responseTimeMs: s.responseTimeMs,
  hintsUsed: s.hintsUsed,
  rounds: s.rounds,
  durationMs: s.durationMs,
  completedAt: s.playedAt.toISOString(),
});

/** The last 4 weeks of play, and the part of it that forms the baseline (everything but the most recent sessions). */
async function loadHistory(patientId: string) {
  const since = new Date(Date.now() - BASELINE_WINDOW_DAYS * 86_400_000);
  const rows = await prisma.gameSession.findMany({ where: { patientId, playedAt: { gte: since } }, orderBy: { playedAt: 'asc' } });
  // Leave out the most recent sessions so a decline does not drag its own baseline down.
  const hist = rows.length > RECENT_SESSIONS + MIN_BASELINE_SAMPLES ? rows.slice(0, -RECENT_SESSIONS) : rows;
  return { rows, hist };
}

/**
 * Recompute the patient's personal baselines from the last 4 weeks of play (excluding the recent window).
 * Accuracy and response time are stored per-game-normalised (see utils/gameNorms), so switching to a
 * naturally slower game never looks like a decline.
 */
export async function recomputeBaselines(patientId: string) {
  const { rows, hist } = await loadHistory(patientId);
  const norms = gameNorms(hist);
  const normal = hist.map((r) => normalise(r, norms)).filter((r) => r !== null);
  const metrics: Record<string, ReturnType<typeof computeBaseline>> = {
    accuracy: computeBaseline(normal.map((r) => r.accuracy)),
    responseTimeMs: computeBaseline(normal.map((r) => r.responseTimeMs)),
  };
  // Usual minutes of play per day: every full day since the first game in the window, days without play count as 0.
  const patient = await prisma.patient.findUnique({ where: { id: patientId }, select: { timezone: true } });
  if (patient && rows.length) {
    const tz = patient.timezone;
    const today = localDate(new Date(), tz);
    const perDay = new Map<string, number>();
    for (const r of rows) {
      const d = localDate(r.playedAt, tz);
      perDay.set(d, (perDay.get(d) ?? 0) + r.durationMs / 60_000);
    }
    const days: number[] = [];
    for (let d = localDate(rows[0].playedAt, tz); d < today; d = addDays(d, 1)) days.push(perDay.get(d) ?? 0);
    if (days.length >= MIN_ACTIVITY_DAYS) metrics.activityMinutes = computeBaseline(days);
  }
  for (const [metric, b] of Object.entries(metrics)) {
    if (!b.sampleSize) continue;
    await prisma.baseline.upsert({
      where: { patientId_metric: { patientId, metric } },
      create: { patientId, metric, ...b },
      update: { ...b, computedAt: new Date() },
    });
  }
  return metrics;
}

/** After a session: check for decline (ML first with personal baseline, local fallback) and raise at most one DECLINE alert per day. */
export async function checkDecline(patientId: string) {
  // Each recent session is judged against its own game's usual; games without a usual yet are left out.
  const norms = gameNorms((await loadHistory(patientId)).hist);
  const latest = await prisma.gameSession.findMany({ where: { patientId }, orderBy: { playedAt: 'desc' }, take: RECENT_SESSIONS * 4 });
  const recent = latest
    .map((s) => normalise(s, norms))
    .filter((s) => s !== null)
    .slice(0, RECENT_SESSIONS);
  const bl = await prisma.baseline.findMany({ where: { patientId } });
  const acc = bl.find((b) => b.metric === 'accuracy');
  const rt = bl.find((b) => b.metric === 'responseTimeMs');

  const baselineMap: Record<string, { median: number; ewma: number; std: number; count: number }> = {};
  if (acc) baselineMap.accuracy = { median: acc.median, ewma: acc.ewma, std: acc.std, count: acc.sampleSize };
  if (rt) baselineMap.responseTimeMs = { median: rt.median, ewma: rt.ewma, std: rt.std, count: rt.sampleSize };

  const ml = await mlDecline({
    patientId,
    sessions: recent.map((s) => ({ accuracy: s.accuracy, responseTimeMs: s.responseTimeMs, playedAt: s.playedAt.toISOString() })),
    baseline: baselineMap,
  });

  let result: { decline: boolean; reason?: string; score?: number; flagged?: boolean; metric?: string };
  let alertReason: string | undefined;
  if (ml) {
    result = ml;
    // The AI service explains in technical terms; families get plain words.
    alertReason = plainReason(ml.metric, recent, acc, rt) ?? undefined;
  } else {
    if (!acc || !rt) return { decline: false, reason: 'No baseline yet' };
    result = detectDeclineLocally(recent, { accuracy: acc, responseTimeMs: rt });
    alertReason = result.reason;
  }
  if (!result.decline) return result;
  // A "mild" decline from the AI service is for trend monitoring only (flagged: false): no alert.
  if (result.flagged === false) return result;

  const lastDecline = await prisma.alert.findFirst({
    where: { patientId, type: 'DECLINE', createdAt: { gte: new Date(Date.now() - DECLINE_COOLDOWN_MS) } },
  });
  if (!lastDecline) {
    await raiseAlert({
      patientId,
      type: 'DECLINE',
      severity: 'WARN',
      title: 'Game scores lower than usual',
      detail: `${alertReason ?? 'Recent games are below the usual range'} (each game compared with its own usual). Not a diagnosis; consider a check-in call.`,
    });
  }
  return result;
}

/** "Accuracy 64% vs usual 84%" / "Answers 8.5s vs usual 5.4s" from the normalised recent sessions and the baseline. */
function plainReason(
  metric: string | undefined,
  recent: { accuracy: number; responseTimeMs: number }[],
  acc?: { median: number },
  rt?: { median: number },
): string | null {
  if (!recent.length) return null;
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  if (metric?.toLowerCase().startsWith('response') && rt) {
    return `Answers ${(mid(recent.map((r) => r.responseTimeMs)) / 1000).toFixed(1)}s vs usual ${(rt.median / 1000).toFixed(1)}s`;
  }
  if (acc) return `Accuracy ${Math.round(mid(recent.map((r) => r.accuracy)) * 100)}% vs usual ${Math.round(acc.median * 100)}%`;
  return null;
}

export async function nextLevel(s: Pick<GameSession, 'patientId' | 'gameId' | 'level' | 'accuracy' | 'responseTimeMs' | 'hintsUsed'>) {
  const ml = await mlDifficulty(s);
  const level = ml?.level ?? nextLevelLocally(s.level, s.accuracy, s.hintsUsed);
  return Math.min(5, Math.max(1, Math.round(level)));
}
