import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { raiseAlert } from '../modules/alerts/service.js';
import { clock12, lastPatientActivity } from '../modules/analysis/activity.js';
import { addDays, localDate, zonedTimeToUtc } from '../utils/time.js';

const HOUR = 3_600_000;

/**
 * Every 15 minutes during the elder's waking hours: if they have not played a game, answered a reminder
 * or pressed SOS for INACTIVITY_HOURS (counted from the start of the waking day), alert the care team
 * by push and email. At most one such alert per patient per day. Only patients with a paired phone are
 * watched, since without a phone there is nothing to measure.
 */
export async function inactivityTick(now = new Date()) {
  const patients = await prisma.patient.findMany({
    where: { deletedAt: null, devices: { some: { revokedAt: null } } },
    select: { id: true, displayName: true, timezone: true },
  });
  let raised = 0;
  for (const p of patients) {
    const today = localDate(now, p.timezone);
    const wakeStart = zonedTimeToUtc(today, env.WAKE_START, p.timezone);
    const wakeEnd = zonedTimeToUtc(today, env.WAKE_END, p.timezone);
    if (now < wakeStart || now >= wakeEnd) continue;

    const last = await lastPatientActivity(p.id);
    const activeToday = Boolean(last && last > wakeStart);
    const quietMs = now.getTime() - (activeToday ? last!.getTime() : wakeStart.getTime());
    if (quietMs < env.INACTIVITY_HOURS * HOUR) continue;

    const already = await prisma.alert.findFirst({
      where: { patientId: p.id, type: 'INACTIVITY', deviceId: null, title: { startsWith: 'No activity' }, createdAt: { gte: wakeStart } },
      select: { id: true },
    });
    if (already) continue;

    const hours = Math.floor(quietMs / HOUR);
    await raiseAlert(
      {
        patientId: p.id,
        type: 'INACTIVITY',
        severity: 'WARN',
        title: activeToday ? `No activity since ${clock12(last!, p.timezone)}` : 'No activity yet today',
        detail: `${p.displayName} has not played a game, answered a reminder or pressed a button for ${hours} hour${hours === 1 ? '' : 's'}. Please call or check in.`,
      },
      { email: true },
    );
    raised++;
  }
  return { watched: patients.length, raised };
}

/**
 * Once a day (evening): a "no brain games for N days" warning and a gentle "less active today" note
 * when today's play is under half of the elder's own usual daily minutes.
 */
export async function dailyActivityTick(now = new Date()) {
  const patients = await prisma.patient.findMany({ where: { deletedAt: null }, select: { id: true, displayName: true, timezone: true } });
  let raised = 0;
  for (const p of patients) {
    const today = localDate(now, p.timezone);
    const dayStart = zonedTimeToUtc(today, '00:00', p.timezone);
    const first = await prisma.gameSession.findFirst({ where: { patientId: p.id }, orderBy: { playedAt: 'asc' }, select: { playedAt: true } });
    if (!first) continue;

    // 1. No games for NO_GAMES_DAYS full days (including today).
    const streakStart = zonedTimeToUtc(addDays(today, -(env.NO_GAMES_DAYS - 1)), '00:00', p.timezone);
    if (first.playedAt < streakStart) {
      const played = await prisma.gameSession.count({ where: { patientId: p.id, playedAt: { gte: streakStart } } });
      const recent = await prisma.alert.findFirst({
        where: { patientId: p.id, type: 'INACTIVITY', title: { startsWith: 'No brain games' }, createdAt: { gte: streakStart } },
        select: { id: true },
      });
      if (!played && !recent) {
        await raiseAlert({
          patientId: p.id,
          type: 'INACTIVITY',
          severity: 'WARN',
          title: `No brain games for ${env.NO_GAMES_DAYS} days`,
          detail: `${p.displayName} has not played any game since ${localDate(streakStart, p.timezone)}. A short game together, or a call, can help.`,
        });
        raised++;
        continue;
      }
    }

    // 2. Today well below the personal usual.
    const base = await prisma.baseline.findUnique({ where: { patientId_metric: { patientId: p.id, metric: 'activityMinutes' } } });
    if (!base || base.sampleSize < 7 || base.median < 5) continue;
    const todays = await prisma.gameSession.findMany({ where: { patientId: p.id, playedAt: { gte: dayStart } }, select: { durationMs: true } });
    const minutes = Math.round(todays.reduce((a, s) => a + s.durationMs, 0) / 60_000);
    if (minutes >= base.median * 0.5) continue;
    const noted = await prisma.alert.findFirst({
      where: { patientId: p.id, type: 'INACTIVITY', title: 'Less active today', createdAt: { gte: dayStart } },
      select: { id: true },
    });
    if (noted) continue;
    await raiseAlert({
      patientId: p.id,
      type: 'INACTIVITY',
      severity: 'INFO',
      title: 'Less active today',
      detail: `Played ${minutes} min today, below the usual ${Math.round(base.median)} min. One day only is no cause for worry; watch if it continues.`,
    });
    raised++;
  }
  return { raised };
}
