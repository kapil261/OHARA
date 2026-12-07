import { Router } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { requirePatientAccess } from '../../middleware/access.js';
import { requireAuth, requireUser } from '../../middleware/auth.js';
import { isWakingTime } from '../../jobs/deviceUnresponsive.js';
import { clock12, lastPatientActivity } from '../analysis/activity.js';
import { localDate } from '../../utils/time.js';

/**
 * Sensors for the care team: the elder's phone as today's "sensor" (check-ins, countdown to the
 * not-responding alert, today's activity), plus the planned hardware sensors.
 */
export const sensorsRouter = Router();

const ADMIN_DEVICE_LABEL = 'Admin view';

/** Hardware sensors on the roadmap (shown as "coming soon"). */
const PLANNED = [
  { id: 'fall', name: 'Fall detection', detail: 'A wearable or the phone notices a hard fall and calls the family at once.', icon: 'fall' },
  { id: 'heart', name: 'Heart rate & SpO₂', detail: 'A simple smartwatch shares pulse and oxygen, with alerts when they leave the usual range.', icon: 'heart' },
  { id: 'motion', name: 'Room motion', detail: 'A small motion sensor shows the elder is moving around the house as usual.', icon: 'motion' },
  { id: 'bed', name: 'Bed sensor', detail: 'Knows when the elder gets up at night, and if they have not got up by morning.', icon: 'bed' },
  { id: 'door', name: 'Door sensor', detail: 'Tells the family if the main door opens late at night.', icon: 'door' },
  { id: 'geofence', name: 'Safe-zone GPS', detail: 'An alert if the elder walks beyond the area the family sets.', icon: 'pin' },
  { id: 'pillbox', name: 'Smart pillbox', detail: 'Confirms the medicine was actually taken from the box.', icon: 'pill' },
];

sensorsRouter.get('/patients/:patientId/sensors', requireAuth, requireUser, requirePatientAccess('view'), async (req, res) => {
  const patientId = req.access!.patientId;
  const now = new Date();
  const patient = await prisma.patient.findUnique({ where: { id: patientId }, select: { displayName: true, timezone: true } });
  const tz = patient?.timezone ?? env.DEFAULT_TIMEZONE;
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const today = localDate(now, tz);

  const [devices, games, replies, alerts, last] = await Promise.all([
    prisma.device.findMany({
      where: { patientId, revokedAt: null, NOT: { label: ADMIN_DEVICE_LABEL } },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, label: true, model: true, appVersion: true, lastSeenAt: true },
    }),
    prisma.gameSession.findMany({ where: { patientId, playedAt: { gte: since } }, select: { gameId: true, playedAt: true, accuracy: true } }),
    prisma.reminderEvent.findMany({
      where: { patientId, at: { gte: since }, status: { in: ['DONE', 'SNOOZED', 'MISSED'] } },
      select: { status: true, at: true, reminder: { select: { title: true } } },
    }),
    prisma.alert.findMany({
      where: { patientId, createdAt: { gte: since }, type: { in: ['SOS', 'INACTIVITY'] } },
      select: { id: true, type: true, title: true, createdAt: true, resolved: true, deviceId: true },
      orderBy: { createdAt: 'desc' },
    }),
    lastPatientActivity(patientId),
  ]);

  const threshold = env.DEVICE_UNRESPONSIVE_MINUTES;
  const minutesAgo = (d: Date | null) => (d ? Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000)) : null);
  const timeline = [
    ...games.map((g) => ({ at: g.playedAt, kind: 'game', title: `Played ${g.gameId.replace(/-/g, ' ')}`, detail: `${Math.round(g.accuracy * 100)}% right` })),
    ...replies.map((r) => ({ at: r.at, kind: 'reminder', title: r.reminder.title, detail: r.status === 'DONE' ? 'Done' : r.status === 'SNOOZED' ? 'Snoozed' : 'Missed' })),
    ...alerts.map((a) => ({ at: a.createdAt, kind: a.type === 'SOS' ? 'sos' : 'alert', title: a.title, detail: a.resolved ? 'Resolved' : 'Open' })),
  ]
    .filter((e) => localDate(e.at, tz) === today)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 30)
    .map((e) => ({ ...e, at: e.at.toISOString(), time: clock12(e.at, tz) }));

  res.json({
    patientName: patient?.displayName ?? 'The patient',
    thresholdMinutes: threshold,
    wakingHours: isWakingTime(now, tz),
    wakeStart: env.WAKE_START,
    wakeEnd: env.WAKE_END,
    serverTime: now.toISOString(),
    lastActivity: last ? { at: last.toISOString(), minutesAgo: minutesAgo(last), time: clock12(last, tz) } : null,
    devices: devices.map((d) => {
      const mins = minutesAgo(d.lastSeenAt);
      return {
        id: d.id,
        label: d.label ?? 'Patient phone',
        model: d.model,
        appVersion: d.appVersion,
        lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
        lastSeenTime: d.lastSeenAt ? clock12(d.lastSeenAt, tz) : null,
        minutesSinceSeen: mins,
        status: mins === null ? 'never' : mins < 10 ? 'online' : mins < threshold ? 'quiet' : 'not_responding',
      };
    }),
    // Only phone alerts (not-responding / offline), not the 'lower activity' ones.
    openAlert: alerts.find((a) => a.type === 'INACTIVITY' && a.deviceId && !a.resolved) ?? null,
    timeline,
    planned: PLANNED,
  });
});
