import { prisma } from '../../lib/prisma.js';
import { zonedParts } from '../../utils/time.js';

/**
 * The last moment the elder actually did something: played a game, answered a reminder
 * ("Done" or "Remind me later") or pressed SOS. A phone that is merely switched on does not count.
 */
export async function lastPatientActivity(patientId: string): Promise<Date | null> {
  const [game, reply, sos] = await Promise.all([
    prisma.gameSession.findFirst({ where: { patientId }, orderBy: { playedAt: 'desc' }, select: { playedAt: true } }),
    prisma.reminderEvent.findFirst({ where: { patientId, status: { in: ['DONE', 'SNOOZED'] } }, orderBy: { at: 'desc' }, select: { at: true } }),
    prisma.alert.findFirst({ where: { patientId, type: 'SOS' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
  ]);
  const times = [game?.playedAt, reply?.at, sos?.createdAt].filter((d): d is Date => Boolean(d));
  return times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
}

/** Local minute of the day (0..1439). */
export function minuteOfDay(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  return p.hour * 60 + p.minute;
}

/** Local time as "9:05 AM". */
export function clock12(date: Date, timeZone: string): string {
  const m = minuteOfDay(date, timeZone);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
