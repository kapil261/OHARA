import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { signAccessToken, type TokenPayload } from '../../lib/tokens.js';
import { parse } from '../../lib/validate.js';
import { requireAuth, requireRole, requireUser } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { buildMe } from '../me/service.js';

/**
 * Admin console: every account by role, role changes, and "Open as" (sign in as any user or patient).
 * Every "Open as" is written to the audit log. Admin only.
 */
export const adminRouter = Router();
const admin = [requireAuth, requireUser, requireRole('ADMIN')] as const;

/** How long an "Open as" session lasts; the admin's own session is untouched. */
const OPEN_AS_TTL = '2h';
const ADMIN_DEVICE_LABEL = 'Admin view';

const ROLES = ['CAREGIVER', 'HEALTH_WORKER', 'ADMIN'] as const;

/** Counts for the admin overview. */
adminRouter.get('/admin/overview', ...admin, async (_req, res) => {
  const [patients, caregivers, healthWorkers, admins, openAlerts, criticalAlerts, devices] = await Promise.all([
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { role: 'CAREGIVER' } }),
    prisma.user.count({ where: { role: 'HEALTH_WORKER' } }),
    prisma.user.count({ where: { role: 'ADMIN' } }),
    prisma.alert.count({ where: { resolvedAt: null, patient: { deletedAt: null } } }),
    prisma.alert.count({ where: { resolvedAt: null, severity: 'CRITICAL', patient: { deletedAt: null } } }),
    prisma.device.count({ where: { revokedAt: null, NOT: { label: ADMIN_DEVICE_LABEL } } }),
  ]);
  res.json({ patients, caregivers, healthWorkers, admins, openAlerts, criticalAlerts, devices });
});

/** Every patient with their care team, phone status and open alerts. */
adminRouter.get('/admin/patients', ...admin, async (_req, res) => {
  const rows = await prisma.patient.findMany({
    where: { deletedAt: null },
    orderBy: { displayName: 'asc' },
    select: {
      id: true,
      displayName: true,
      fullName: true,
      age: true,
      place: true,
      language: true,
      createdAt: true,
      team: { select: { memberRole: true, isOwner: true, relation: true, user: { select: { id: true, name: true, email: true, phone: true } } } },
      devices: { where: { revokedAt: null, NOT: { label: ADMIN_DEVICE_LABEL } }, select: { lastSeenAt: true } },
      alerts: { where: { resolvedAt: null }, select: { severity: true } },
    },
  });
  const online = (d: { lastSeenAt: Date | null }) => !!d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 30 * 60_000;
  res.json(
    rows.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      fullName: p.fullName,
      age: p.age,
      place: p.place,
      language: p.language,
      createdAt: p.createdAt,
      caregivers: p.team.filter((m) => m.memberRole === 'CAREGIVER').map((m) => ({ ...m.user, relation: m.relation, isOwner: m.isOwner })),
      healthWorkers: p.team.filter((m) => m.memberRole === 'HEALTH_WORKER').map((m) => ({ ...m.user, relation: m.relation })),
      phones: p.devices.length,
      phoneOnline: p.devices.some(online),
      openAlerts: p.alerts.length,
      criticalAlerts: p.alerts.filter((a) => a.severity === 'CRITICAL').length,
    })),
  );
});

/** Accounts of one role, with the patients each one is linked to. */
adminRouter.get('/admin/users', ...admin, async (req, res) => {
  const q = parse(z.object({ role: z.enum(ROLES).optional() }), req.query);
  const users = await prisma.user.findMany({
    where: q.role ? { role: q.role } : {},
    orderBy: [{ role: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
      lastLoginAt: true,
      memberships: {
        where: { patient: { deletedAt: null } },
        select: { relation: true, isOwner: true, patient: { select: { id: true, displayName: true } } },
      },
    },
  });
  res.json(
    users.map((u) => ({
      ...u,
      memberships: undefined,
      patients: u.memberships.map((m) => ({ id: m.patient.id, displayName: m.patient.displayName, relation: m.relation, isOwner: m.isOwner })),
    })),
  );
});

/** Change an account's role (caregiver, health worker or admin). An admin cannot demote themselves. */
adminRouter.patch('/admin/users/:userId/role', ...admin, async (req, res) => {
  const body = parse(z.object({ role: z.enum(ROLES) }), req.body);
  if (String(req.params.userId) === req.auth!.sub) throw badRequest('You cannot change your own role');
  const user = await prisma.user.findUnique({ where: { id: String(req.params.userId) }, select: { id: true, role: true } });
  if (!user) throw notFound('User');
  await prisma.user.update({ where: { id: user.id }, data: { role: body.role } });
  // Revoke their sessions so the new role applies on their next sign-in.
  await prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit('admin.role_changed', { actorId: req.auth!.sub, meta: { userId: user.id, from: user.role, to: body.role } });
  res.json({ id: user.id, role: body.role });
});

/** "Open as": a short-lived session for another account. The admin keeps their own session. */
adminRouter.post('/admin/users/:userId/open', ...admin, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: String(req.params.userId) }, select: { id: true, role: true, activePatientId: true } });
  if (!user) throw notFound('User');
  if (user.id === req.auth!.sub) throw badRequest('That is your own account');
  const auth: TokenPayload = { sub: user.id, kind: 'user', role: user.role, patientId: user.activePatientId };
  await audit('admin.open_as_user', { actorId: req.auth!.sub, patientId: user.activePatientId, meta: { userId: user.id } });
  res.json({ token: signAccessToken(auth, OPEN_AS_TTL), me: await buildMe(auth), expiresIn: OPEN_AS_TTL });
});

/** "Open as patient": the elder's screen, through one reusable "Admin view" device per patient. */
adminRouter.post('/admin/patients/:patientId/open', ...admin, async (req, res) => {
  const patient = await prisma.patient.findFirst({ where: { id: String(req.params.patientId), deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound('Patient');
  const device =
    (await prisma.device.findFirst({ where: { patientId: patient.id, label: ADMIN_DEVICE_LABEL, revokedAt: null } })) ??
    (await prisma.device.create({ data: { patientId: patient.id, label: ADMIN_DEVICE_LABEL, appVersion: 'admin' } }));
  const auth: TokenPayload = { sub: device.id, kind: 'device', role: 'PATIENT', patientId: patient.id };
  await audit('admin.open_as_patient', { actorId: req.auth!.sub, patientId: patient.id, meta: { deviceId: device.id } });
  res.json({ token: signAccessToken(auth, OPEN_AS_TTL), me: await buildMe(auth), expiresIn: OPEN_AS_TTL });
});
