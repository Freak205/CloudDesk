jest.setTimeout(60000);
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const db = require('./helpers/db');
const User = require('../src/models/User');
const { createUser, authCookie } = require('./helpers/auth');
const { COOKIE_NAME, signToken } = require('../src/services/tokenService');

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(() => db.clear());
afterAll(() => db.disconnect());

const cookieValue = (res) => {
  const c = (res.headers['set-cookie'] || []).find((x) => x.startsWith(`${COOKIE_NAME}=`));
  return c ? c.split(';')[0] : null;
};
const login = (email, password = 'Password123!') => request(app).post('/api/auth/login').send({ email, password });
const me = (cookie) => request(app).get('/api/auth/me').set('Cookie', cookie);

describe('token versioning', () => {
  test('login token carries tv and works', async () => {
    const u = await createUser();
    const res = await login(u.email);
    const cookie = cookieValue(res);
    expect(jwt.decode(cookie.split('=')[1]).tv).toBe(0);
    expect((await me(cookie)).status).toBe(200);
  });

  test('token with wrong tv is rejected with the clear message', async () => {
    const u = await createUser();
    const bad = `${COOKIE_NAME}=${signToken(u._id, { tv: 5 })}`;
    const res = await me(bad);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Session is no longer valid. Please log in again.');
  });

  test('legacy token without tv is valid only while version is 0', async () => {
    const u = await createUser();
    const legacy = `${COOKIE_NAME}=${jwt.sign({ sub: String(u._id) }, process.env.JWT_SECRET, { expiresIn: '1h' })}`;
    expect((await me(legacy)).status).toBe(200);
    await User.updateOne({ _id: u._id }, { $inc: { tokenVersion: 1 } });
    expect((await me(legacy)).status).toBe(401);
  });

  test('tokenVersion never appears in any user JSON', async () => {
    const admin = await createUser({ role: 'admin' });
    const reg = await request(app).post('/api/auth/register').send({ name: 'Reg User', email: 'reg@example.com', password: 'supersecret1' });
    const cookie = authCookie(admin);
    const outputs = [
      reg.body,
      (await login(admin.email)).body,
      (await me(cookie)).body,
      (await request(app).get('/api/users').set('Cookie', cookie)).body,
      (await request(app).get(`/api/users/${admin._id}`).set('Cookie', cookie)).body,
      (await request(app).put('/api/users/me/profile').set('Cookie', cookie).send({ name: 'New Name' })).body,
      (await request(app).get('/api/users/assignable').set('Cookie', cookie)).body,
    ];
    for (const o of outputs) expect(JSON.stringify(o)).not.toMatch(/tokenVersion/);
    expect(JSON.stringify(admin.toJSON())).not.toMatch(/tokenVersion/);
    expect(JSON.stringify(admin.toObject())).not.toMatch(/tokenVersion/);
  });
});

describe('logout revokes the session', () => {
  test('replaying the cookie after logout is rejected', async () => {
    const u = await createUser();
    const cookie = cookieValue(await login(u.email));
    expect((await me(cookie)).status).toBe(200);
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(200);
    expect(cookieValue(out)).toBe(`${COOKIE_NAME}=`);
    const replay = await me(cookie);
    expect(replay.status).toBe(401);
    expect(replay.body.message).toMatch(/no longer valid/i);
    expect((await User.findById(u._id)).tokenVersion).toBe(1);
  });

  test('logout also ends other sessions of the same user; a fresh login works', async () => {
    const u = await createUser();
    const a = cookieValue(await login(u.email));
    const b = cookieValue(await login(u.email));
    await request(app).post('/api/auth/logout').set('Cookie', a);
    expect((await me(b)).status).toBe(401);
    expect((await me(cookieValue(await login(u.email)))).status).toBe(200);
  });

  test('logout with no, garbage, or stale cookie is 200 and does not bump', async () => {
    const u = await createUser();
    expect((await request(app).post('/api/auth/logout')).status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set('Cookie', `${COOKIE_NAME}=garbage`)).status).toBe(200);
    const stale = `${COOKIE_NAME}=${signToken(u._id, { tv: 9 })}`;
    expect((await request(app).post('/api/auth/logout').set('Cookie', stale)).status).toBe(200);
    expect((await User.findById(u._id)).tokenVersion).toBe(0);
  });
});

describe('password change', () => {
  test('old cookie rejected, fresh cookie issued and works', async () => {
    const u = await createUser();
    const oldCookie = cookieValue(await login(u.email));
    const res = await request(app)
      .put('/api/users/me/profile')
      .set('Cookie', oldCookie)
      .send({ currentPassword: 'Password123!', newPassword: 'BrandNew456!' });
    expect(res.status).toBe(200);
    const fresh = cookieValue(res);
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(oldCookie);
    expect((await me(fresh)).status).toBe(200);
    expect((await me(oldCookie)).status).toBe(401);
    expect((await login(u.email, 'BrandNew456!')).status).toBe(200);
  });

  test('name-only change keeps sessions and sets no new cookie', async () => {
    const u = await createUser();
    const cookie = cookieValue(await login(u.email));
    const res = await request(app).put('/api/users/me/profile').set('Cookie', cookie).send({ name: 'Renamed User' });
    expect(res.status).toBe(200);
    expect(cookieValue(res)).toBeNull();
    expect((await me(cookie)).status).toBe(200);
  });

  test('failed password change does not revoke', async () => {
    const u = await createUser();
    const cookie = cookieValue(await login(u.email));
    const res = await request(app).put('/api/users/me/profile').set('Cookie', cookie).send({ currentPassword: 'nope-nope-1', newPassword: 'BrandNew456!' });
    expect(res.status).toBe(400);
    expect((await me(cookie)).status).toBe(200);
  });
});

describe('admin actions end stale sessions', () => {
  test('role change invalidates the target user token', async () => {
    const admin = await createUser({ role: 'admin' });
    const eng = await createUser();
    const engCookie = cookieValue(await login(eng.email));
    const res = await request(app).put(`/api/users/${eng._id}`).set('Cookie', authCookie(admin)).send({ role: 'admin' });
    expect(res.status).toBe(200);
    expect((await me(engCookie)).status).toBe(401);
    expect((await me(cookieValue(await login(eng.email)))).status).toBe(200);
  });

  test('name-only edit by admin does not invalidate', async () => {
    const admin = await createUser({ role: 'admin' });
    const eng = await createUser();
    const engCookie = cookieValue(await login(eng.email));
    await request(app).put(`/api/users/${eng._id}`).set('Cookie', authCookie(admin)).send({ name: 'Other Name' });
    expect((await me(engCookie)).status).toBe(200);
  });

  test('deactivation then reactivation does not resurrect the old token', async () => {
    const admin = await createUser({ role: 'admin' });
    const eng = await createUser();
    const engCookie = cookieValue(await login(eng.email));
    await request(app).patch(`/api/users/${eng._id}/status`).set('Cookie', authCookie(admin)).send({ isActive: false });
    expect((await me(engCookie)).status).toBe(403);
    await request(app).patch(`/api/users/${eng._id}/status`).set('Cookie', authCookie(admin)).send({ isActive: true });
    expect((await me(engCookie)).status).toBe(401);
    expect((await login(eng.email)).status).toBe(200);
  });
});
