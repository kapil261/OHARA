import { env } from '../../config/env.js';
import { mlAnalysis, mlAnalysisDashboard } from '../../integrations/mlClient.js';
import { prisma } from '../../lib/prisma.js';
import { notFound } from '../../utils/errors.js';
import { addDays, localDate } from '../../utils/time.js';
import { clock12, lastPatientActivity, minuteOfDay } from './activity.js';

export const ANALYSIS_RANGES = [7, 14, 30] as const;
export type AnalysisRange = (typeof ANALYSIS_RANGES)[number];

// Earlier history sent with the range so each game can be compared with its own usual.
const HISTORY_DAYS = 60;

const hhmmToMinute = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/**
 * Gathers the patient's games and reminders (in their local time) and asks the AI service for the
 * full care analysis. When the AI service is unavailable, returns `available: false` with the
 * inactivity status that the backend can still work out on its own.
 */
export async function analysisFor(patientId: string, range: AnalysisRange = 7, now = new Date(), kind: 'summary' | 'dashboard' = 'summary') {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: { displayName: true, fullName: true, age: true, place: true, language: true, timezone: true },
  });
  if (!patient) throw notFound('Patient');
  const tz = patient.timezone;
  const today = localDate(now, tz);
  const dates = Array.from({ length: range }, (_, i) => addDays(today, i - (range - 1)));
  const since = new Date(now.getTime() - (range + HISTORY_DAYS + 1) * 86_400_000);

  const [sessions, occurrences, last, activity] = await Promise.all([
    prisma.gameSession.findMany({ where: { patientId, playedAt: { gte: since, lte: now } }, orderBy: { playedAt: 'asc' } }),
    prisma.reminderOccurrence.findMany({
      where: { patientId, date: { in: dates } },
      include: { reminder: { select: { title: true, kind: true } } },
      orderBy: { dueAt: 'asc' },
    }),
    lastPatientActivity(patientId),
    prisma.baseline.findUnique({ where: { patientId_metric: { patientId, metric: 'activityMinutes' } } }),
  ]);

  const minutesSinceLastActivity = last ? Math.max(0, (now.getTime() - last.getTime()) / 60_000) : null;
  const lastActivity = last ? { at: last.toISOString(), date: localDate(last, tz), time: clock12(last, tz) } : null;

  const ml = await (kind === 'dashboard' ? mlAnalysisDashboard : mlAnalysis)({
    patientId,
    name: patient.displayName,
    today,
    nowMinute: minuteOfDay(now, tz),
    dates,
    sessions: sessions.map((s) => ({
      gameId: s.gameId,
      level: s.level,
      accuracy: s.accuracy,
      responseTimeMs: s.responseTimeMs,
      hintsUsed: s.hintsUsed,
      rounds: s.rounds,
      durationMs: s.durationMs,
      date: localDate(s.playedAt, tz),
      minute: minuteOfDay(s.playedAt, tz),
    })),
    reminders: occurrences.map((o) => ({
      title: o.reminder.title,
      kind: o.reminder.kind,
      date: o.date,
      dueMinute: minuteOfDay(o.dueAt, tz),
      status: o.status,
      doneMinute: o.completedAt ? minuteOfDay(o.completedAt, tz) : null,
      delayMinutes: o.completedAt ? Math.max(0, Math.round((o.completedAt.getTime() - o.dueAt.getTime()) / 60_000)) : null,
    })),
    minutesSinceLastActivity,
    activityBaselineMinutes: activity && activity.sampleSize >= 7 ? activity.median : null,
    wakeStartMinute: hhmmToMinute(env.WAKE_START),
    wakeEndMinute: hhmmToMinute(env.WAKE_END),
  });

  if (!ml) {
    return {
      available: false as const,
      patientId,
      rangeDays: range,
      lastActivity,
      minutesSinceLastActivity: minutesSinceLastActivity === null ? null : Math.round(minutesSinceLastActivity),
      reason: 'The AI analysis service is not reachable right now. Weekly progress is still available.',
    };
  }
  const profile = { displayName: patient.displayName, fullName: patient.fullName, age: patient.age, place: patient.place, language: patient.language };
  return { available: true as const, ...ml, profile, lastActivity, generatedAt: now.toISOString() };
}
