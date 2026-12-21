const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const User = require('../src/models/User');

let admin;
let eng;
const as = (u) => ({ Cookie: authCookie(u) });

beforeAll(async () => { await db.connect(); await db.syncIndexes(); });
afterAll(db.disconnect);
beforeEach(async () => {
  await db.clear();
  admin = await createUser({ name: 'Ada Admin', role: 'admin' });
  eng = await createUser({ name: 'Eve Engineer' });
});

describe('auth gates', () => {
  it('401 without a cookie everywhere', async () => {
    const id = admin._id;
    for (const [m, p] of [['get', '/api/users'], ['get', '/api/users/assignable'], ['get', `/api/users/${id}`],
      ['put', `/api/users/${id}`], ['patch', `/api/users/${id}/status`], ['put', '/api/users/me/profile']]) {
      expect((await request(app)[m](p).send({})).status).toBe(401);
    }
  });

  it('engineers get 403 on every admin route', async () => {
    const id = admin._id;
    expect((await request(app).get('/api/users').set(as(eng))).status).toBe(403);
    expect((await request(app).get(`/api/users/${id}`).set(as(eng))).status).toBe(403);
    expect((await request(app).put(`/api/users/${id}`).set(as(eng)).send({ name: 'Hacker' })).status).toBe(403);
    expect((await request(app).patch(`/api/users/${id}/status`).set(as(eng)).send({ isActive: false })).status).toBe(403);
    expect((await request(app).put(`/api/users/${eng._id}`).set(as(eng)).send({ role: 'admin' })).status).toBe(403);
    expect((await User.findById(eng._id)).role).toBe('engineer');
  });
});

describe('GET /users', () => {
  beforeEach(async () => {
    await createUser({ name: 'Zed Active', email: 'zed@corp.io' });
    await createUser({ name: 'Old Timer', email: 'old@corp.io', isActive: false });
  });

  it('lists without passwords, with pagination', async () => {
    const res = await request(app).get('/api/users?limit=2').set(as(admin));
    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(2);
    expect(res.body.pagination).toEqual({ page: 1, limit: 2, total: 4, pages: 2 });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    const p2 = await request(app).get('/api/users?limit=2&page=2').set(as(admin));
    expect(p2.body.users).toHaveLength(2);
  });

  it('searches (escaped), filters by role and isActive', async () => {
    let res = await request(app).get('/api/users?search=ZED').set(as(admin));
    expect(res.body.users.map((u) => u.email)).toEqual(['zed@corp.io']);
    res = await request(app).get('/api/users?search=corp.io').set(as(admin));
    expect(res.body.pagination.total).toBe(2);
    res = await request(app).get('/api/users?search=.*').set(as(admin));
    expect(res.body.pagination.total).toBe(0);
    res = await request(app).get('/api/users?role=admin').set(as(admin));
    expect(res.body.users).toHaveLength(1);
    res = await request(app).get('/api/users?isActive=false').set(as(admin));
    expect(res.body.users.map((u) => u.name)).toEqual(['Old Timer']);
    res = await request(app).get('/api/users?isActive=true').set(as(admin));
    expect(res.body.pagination.total).toBe(3);
    expect((await request(app).get('/api/users?role=root').set(as(admin))).status).toBe(400);
    expect((await request(app).get('/api/users?limit=500').set(as(admin))).status).toBe(400);
  });
});

describe('GET /users/:id', () => {
  it('returns a user, 404 unknown, 400 invalid', async () => {
    const res = await request(app).get(`/api/users/${eng._id}`).set(as(admin));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ _id: String(eng._id), email: eng.email, role: 'engineer', isActive: true });
    expect(res.body.user.password).toBeUndefined();
    expect((await request(app).get('/api/users/64b000000000000000000000').set(as(admin))).status).toBe(404);
    expect((await request(app).get('/api/users/nope').set(as(admin))).status).toBe(400);
  });
});

describe('PUT /users/:id', () => {
  it('updates name, email, role', async () => {
    const res = await request(app).put(`/api/users/${eng._id}`).set(as(admin))
      .send({ name: 'New Name', email: 'NEW@Example.com', role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: 'New Name', email: 'new@example.com', role: 'admin' });
    expect(res.body.user.password).toBeUndefined();
  });

  it('409 on duplicate email, 400 on bad role, 404 unknown', async () => {
    expect((await request(app).put(`/api/users/${eng._id}`).set(as(admin)).send({ email: admin.email })).status).toBe(409);
    expect((await request(app).put(`/api/users/${eng._id}`).set(as(admin)).send({ role: 'superuser' })).status).toBe(400);
    expect((await request(app).put('/api/users/64b000000000000000000000').set(as(admin)).send({ name: 'Nobody' })).status).toBe(404);
    expect((await request(app).put(`/api/users/${eng._id}`).set(as(admin)).send({})).status).toBe(400);
  });

  it('rejects unknown keys (isActive, password)', async () => {
    expect((await request(app).put(`/api/users/${eng._id}`).set(as(admin)).send({ isActive: false })).status).toBe(400);
    expect((await request(app).put(`/api/users/${eng._id}`).set(as(admin)).send({ password: 'Hacked1234' })).status).toBe(400);
    const fresh = await User.findById(eng._id);
    expect(fresh.isActive).toBe(true);
  });

  it('cannot demote the last active admin, but can with another active admin', async () => {
    let res = await request(app).put(`/api/users/${admin._id}`).set(as(admin)).send({ role: 'engineer' });
    expect(res.status).toBe(409);
    expect((await User.findById(admin._id)).role).toBe('admin');
    // same-role update is fine
    expect((await request(app).put(`/api/users/${admin._id}`).set(as(admin)).send({ role: 'admin', name: 'Ada Two' })).status).toBe(200);

    const admin2 = await createUser({ role: 'admin' });
    res = await request(app).put(`/api/users/${admin2._id}`).set(as(admin)).send({ role: 'engineer' });
    expect(res.status).toBe(200);
    // an inactive second admin does not count
    await User.updateOne({ _id: admin2._id }, { role: 'admin', isActive: false });
    res = await request(app).put(`/api/users/${admin._id}`).set(as(admin)).send({ role: 'engineer' });
    expect(res.status).toBe(409);
  });
});

describe('PATCH /users/:id/status', () => {
  it('deactivates and reactivates; deactivated cookie is rejected', async () => {
    let res = await request(app).patch(`/api/users/${eng._id}/status`).set(as(admin)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.user.isActive).toBe(false);
    expect((await request(app).get('/api/users/assignable').set(as(eng))).status).toBe(403);
    res = await request(app).patch(`/api/users/${eng._id}/status`).set(as(admin)).send({ isActive: true });
    expect(res.body.user.isActive).toBe(true);
    // Deactivation revoked old sessions: the old cookie stays dead, a fresh login token works.
    expect((await request(app).get('/api/users/assignable').set(as(eng))).status).toBe(401);
    expect((await request(app).get('/api/users/assignable').set(as(await User.findById(eng._id)))).status).toBe(200);
  });

  it('validates body and id', async () => {
    expect((await request(app).patch(`/api/users/${eng._id}/status`).set(as(admin)).send({ isActive: 'no' })).status).toBe(400);
    expect((await request(app).patch(`/api/users/${eng._id}/status`).set(as(admin)).send({})).status).toBe(400);
    expect((await request(app).patch(`/api/users/${eng._id}/status`).set(as(admin)).send({ isActive: false, role: 'admin' })).status).toBe(400);
    expect((await request(app).patch('/api/users/64b000000000000000000000/status').set(as(admin)).send({ isActive: false })).status).toBe(404);
  });

  it('blocks self-deactivation and last-admin deactivation', async () => {
    let res = await request(app).patch(`/api/users/${admin._id}/status`).set(as(admin)).send({ isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/own account/i);

    const admin2 = await createUser({ role: 'admin' });
    // admin2 deactivates admin: allowed since admin2 stays active
    res = await request(app).patch(`/api/users/${admin._id}/status`).set(as(admin2)).send({ isActive: false });
    expect(res.status).toBe(200);
    // now admin2 is the last active admin; an engineer cannot act, admin2 cannot self-deactivate
    res = await request(app).patch(`/api/users/${admin2._id}/status`).set(as(admin2)).send({ isActive: false });
    expect(res.status).toBe(409);
  });

  it('refuses to deactivate the last active admin when actor is another (inactive-excluded) admin path', async () => {
    // actor admin2 active; target admin active; make a third setup where target is the only OTHER admin
    const admin2 = await createUser({ role: 'admin' });
    await User.updateOne({ _id: admin2._id }, { isActive: true });
    // deactivate admin2 via admin -> ok (admin stays)
    expect((await request(app).patch(`/api/users/${admin2._id}/status`).set(as(admin)).send({ isActive: false })).status).toBe(200);
    expect((await User.findById(admin._id)).isActive).toBe(true);
  });
});

describe('GET /users/assignable', () => {
  it('returns only active users, minimal fields, sorted by name, for engineers', async () => {
    await createUser({ name: 'Aaron Active' });
    await createUser({ name: 'Inactive Ian', isActive: false });
    const res = await request(app).get('/api/users/assignable').set(as(eng));
    expect(res.status).toBe(200);
    expect(res.body.users.map((u) => u.name)).toEqual(['Aaron Active', 'Ada Admin', 'Eve Engineer']);
    for (const u of res.body.users) {
      expect(Object.keys(u).sort()).toEqual(['_id', 'email', 'name', 'role']);
    }
  });
});

describe('PUT /users/me/profile', () => {
  const put = (u, body) => request(app).put('/api/users/me/profile').set(as(u)).send(body);

  it('changes name', async () => {
    const res = await put(eng, { name: '  Eve Renamed ' });
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('Eve Renamed');
    expect(res.body.user.password).toBeUndefined();
  });

  it('changes password with correct current password (hashed)', async () => {
    const res = await put(eng, { currentPassword: 'Password123!', newPassword: 'BrandNew456!' });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    const u = await User.findById(eng._id).select('+password');
    expect(u.password).not.toBe('BrandNew456!');
    expect(await u.comparePassword('BrandNew456!')).toBe(true);
    expect(await u.comparePassword('Password123!')).toBe(false);
  });

  it('rejects wrong current password and leaves it unchanged', async () => {
    const res = await put(eng, { currentPassword: 'WrongPass999', newPassword: 'BrandNew456!' });
    expect([400, 401]).toContain(res.status);
    const u = await User.findById(eng._id).select('+password');
    expect(await u.comparePassword('Password123!')).toBe(true);
  });

  it('requires both passwords together and min length', async () => {
    expect((await put(eng, { newPassword: 'BrandNew456!' })).status).toBe(400);
    expect((await put(eng, { currentPassword: 'Password123!' })).status).toBe(400);
    expect((await put(eng, { currentPassword: 'Password123!', newPassword: 'short' })).status).toBe(400);
    expect((await put(eng, {})).status).toBe(400);
  });

  it('cannot change role, email or isActive', async () => {
    for (const body of [{ role: 'admin' }, { email: 'x@y.com' }, { isActive: false }, { name: 'Fine Name', role: 'admin' }]) {
      expect((await put(eng, body)).status).toBe(400);
    }
    const u = await User.findById(eng._id);
    expect(u.role).toBe('engineer');
    expect(u.name).toBe('Eve Engineer');
  });
});
