import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  patient: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  device: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
  refreshToken: { updateMany: vi.fn() },
  alert: { count: vi.fn() },
  auditLog: { create: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));
const buildMe = vi.hoisted(() => vi.fn(async (auth: { sub: string; role: string }) => ({ id: auth.sub, role: auth.role })));
vi.mock('../src/modules/me/service.js', () => ({ buildMe }));

const { signAccessToken, verifyAccessToken } = await import('../src/lib/tokens.js');
const { createApp } = await import('../src/app.js');
const app = createApp();

const bearer = (sub: string, role: 'ADMIN' | 'CAREGIVER' | 'HEALTH_WORKER') => `Bearer ${signAccessToken({ sub, kind: 'user', role, patientId: null })}`;
const ADMIN = bearer('admin-1', 'ADMIN');

beforeEach(() => {
  vi.resetAllMocks();
  buildMe.mockImplementation(async (auth) => ({ id: auth.sub, role: auth.role }));
  db.auditLog.create.mockResolvedValue({});
});

describe('admin console', () => {
  it('rejects everyone who is not an admin', async () => {
    for (const role of ['CAREGIVER', 'HEALTH_WORKER'] as const) {
      const auth = bearer('u1', role);
      expect((await request(app).get('/api/admin/overview').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).get('/api/admin/users').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).post('/api/admin/users/u2/open').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).post('/api/admin/patients/p1/open').set('Authorization', auth)).status).toBe(403);
    }
    expect((await request(app).get('/api/admin/overview')).status).toBe(401);
  });

  it('a patient device cannot use the admin console', async () => {
    db.device.findUnique.mockResolvedValue({ id: 'd1', revokedAt: null, lastSeenAt: new Date() });
    const auth = `Bearer ${signAccessToken({ sub: 'd1', kind: 'device', role: 'PATIENT', patientId: 'p1' })}`;
    expect((await request(app).get('/api/admin/overview').set('Authorization', auth)).status).toBe(403);
  });

  it('lists users of one role with their patients', async () => {
    db.user.findMany.mockResolvedValue([
      { id: 'u1', name: 'Rina', email: 'rina@example.com', phone: null, role: 'CAREGIVER', createdAt: new Date(), lastLoginAt: null, memberships: [{ relation: 'Daughter', isOwner: true, patient: { id: 'p1', displayName: 'Bina' } }] },
    ]);
    const res = await request(app).get('/api/admin/users?role=CAREGIVER').set('Authorization', ADMIN);
    expect(res.status).toBe(200);
    expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { role: 'CAREGIVER' } }));
    expect(res.body[0]).toMatchObject({ id: 'u1', patients: [{ id: 'p1', displayName: 'Bina', isOwner: true }] });
    expect(res.body[0].memberships).toBeUndefined();
  });

  it('"Open as" a user returns a 2-hour session for that user and writes the audit log', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'u1', role: 'CAREGIVER', activePatientId: 'p1' });
    const res = await request(app).post('/api/admin/users/u1/open').set('Authorization', ADMIN);
    expect(res.status).toBe(200);
    const t = verifyAccessToken(res.body.token);
    expect(t).toMatchObject({ sub: 'u1', kind: 'user', role: 'CAREGIVER', patientId: 'p1' });
    expect(res.body.expiresIn).toBe('2h');
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'admin.open_as_user', actorId: 'admin-1' }) }));
  });

  it('"Open as" refuses your own account and unknown users', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'admin-1', role: 'ADMIN', activePatientId: null });
    expect((await request(app).post('/api/admin/users/admin-1/open').set('Authorization', ADMIN)).status).toBe(400);
    db.user.findUnique.mockResolvedValue(null);
    expect((await request(app).post('/api/admin/users/nope/open').set('Authorization', ADMIN)).status).toBe(404);
  });

  it('"Open as patient" reuses one Admin view device and returns a device session', async () => {
    db.patient.findFirst.mockResolvedValue({ id: 'p1' });
    db.device.findFirst.mockResolvedValue({ id: 'dev-admin', patientId: 'p1', label: 'Admin view' });
    const res = await request(app).post('/api/admin/patients/p1/open').set('Authorization', ADMIN);
    expect(res.status).toBe(200);
    expect(db.device.create).not.toHaveBeenCalled();
    expect(verifyAccessToken(res.body.token)).toMatchObject({ sub: 'dev-admin', kind: 'device', role: 'PATIENT', patientId: 'p1' });
  });

  it('changes a role, revokes their sessions, and refuses to change your own', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'u1', role: 'CAREGIVER' });
    const res = await request(app).patch('/api/admin/users/u1/role').set('Authorization', ADMIN).send({ role: 'HEALTH_WORKER' });
    expect(res.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { role: 'HEALTH_WORKER' } });
    expect(db.refreshToken.updateMany).toHaveBeenCalled();
    expect((await request(app).patch('/api/admin/users/admin-1/role').set('Authorization', ADMIN).send({ role: 'CAREGIVER' })).status).toBe(400);
    expect((await request(app).patch('/api/admin/users/u1/role').set('Authorization', ADMIN).send({ role: 'PATIENT' })).status).toBe(400);
  });
});
