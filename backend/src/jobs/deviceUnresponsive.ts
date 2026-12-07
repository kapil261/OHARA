import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { raiseAlert } from '../modules/alerts/service.js';
import { minuteOfDay } from '../modules/analysis/activity.js';

const ADMIN_DEVICE_LABEL = 'Admin view';
const hhmm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** True during the elder's waking hours (a phone switched off at night is normal). */
export const isWakingTime = (now: Date, timeZone: string) => {
  const m = minuteOfDay(now, timeZone);
  return m >= hhmm(env.WAKE_START) && m < hhmm(env.WAKE_END);
};

/**
 * Every 5 minutes: an elder's phone that has not contacted the server for DEVICE_UNRESPONSIVE_MINUTES (default 40)
 * during waking hours raises one "not responding" alert for the care team (push + email), once per offline spell.
 * The phone checks in every few minutes while OHARA is open, so silence means it is off, out of network or unused.
 * Longer silences are still covered by the 48-hour "phone offline" alert.
 */
export async function deviceUnresponsiveTick(now = new Date()) {
  const cutoff = new Date(now.getTime() - env.DEVICE_UNRESPONSIVE_MINUTES * 60_000);
  const quiet = await prisma.device.findMany({
    where: {
      revokedAt: null,
      lastSeenAt: { lte: cutoff },
      NOT: { label: ADMIN_DEVICE_LABEL },
      patient: { deletedAt: null },
    },
    include: { patient: { select: { displayName: true, timezone: true } } },
  });
  let raised = 0;
  for (const d of quiet) {
    if (!isWakingTime(now, d.patient.timezone)) continue;
    // One alert per offline spell: skip if we already alerted since this phone was last seen.
    const already = await prisma.alert.findFirst({
      where: { deviceId: d.id, type: 'INACTIVITY', createdAt: { gte: d.lastSeenAt! } },
      select: { id: true },
    });
    if (already) continue;
    const minutes = Math.round((now.getTime() - d.lastSeenAt!.getTime()) / 60_000);
    const spoken = minutes >= 120 ? `${Math.floor(minutes / 60)} hours` : `${minutes} minutes`;
    await raiseAlert(
      {
        patientId: d.patientId,
        type: 'INACTIVITY',
        severity: 'WARN',
        title: `Not responding for ${spoken}`,
        detail: `${d.patient.displayName}'s phone (${d.label ?? 'patient device'}) has not checked in for ${spoken}. Please call or check on ${d.patient.displayName}.`,
        deviceId: d.id,
      },
      { email: true },
    );
    raised++;
  }
  return { quiet: quiet.length, raised };
}
