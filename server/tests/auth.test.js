jest.setTimeout(60000);
const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');
const User = require('../src/models/User');
const { createUser, authCookie } = require('./helpers/auth');
const { COOKIE_NAME } = require('../src/services/tokenService');

const valid = (o = {}) => ({ name: 'Jane Doe', email: 'jane@example.com', password: 'supersecret1', ...o });
const setCookie = (res) => (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${COOKIE_NAME}=`));

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(() => db.clear());
afterAll(() => db.disconnect());

describe('POST /api/auth/register', () => {
  test('creates engineer, sets httpOnly cookie, hides password', async () => {
    const res = await request(app).post('/api/auth/register').send(valid());
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Jane Doe', email: 'jane@example.com', role: 'engineer', isActive: true });
    expect(res.body.user.password).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('supersecret1');

    const cookie = setCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Secure/i);

    const stored = await User.findOne({ email: 'jane@example.com' }).select('+password');
    expect(stored.password).not.toBe('supersecret1');
    expect(stored.password).toMatch(/^\$2[aby]\$/);
  });

  test('normalizes email and trims name', async () => {
    const res = await request(app).post('/api/auth/register').send(valid({ name: '  Jane Doe ', email: '  JANE@Example.COM ' }));
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('jane@example.com');
    expect(res.body.user.name).toBe('Jane Doe');
  });

  test.each([['role', 'admin'], ['isActive', false]])('rejects unknown key %s with 400 and creates no user', async (key, value) => {
    const res = await request(app).post('/api/auth/register').send(valid({ [key]: value }));
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(await User.countDocuments()).toBe(0);
  });

  test('duplicate email returns 409, case-insensitively', async () => {
    await request(app).post('/api/auth/register').send(valid()).expect(201);
    const res = await request(app).post('/api/auth/register').send(valid({ email: 'JANE@EXAMPLE.COM' }));
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(await User.countDocuments()).toBe(1);
  });

  test.each([
    ['invalid email', { email: 'not-an-email' }],
    ['short password', { password: 'short' }],
    ['long password', { password: 'x'.repeat(129) }],
    ['short name', { name: 'J' }],
    ['missing email', { email: undefined }],
    ['missing password', { password: undefined }],
    ['missing name', { name: undefined }],
  ])('400 for %s', async (_label, override) => {
    const res = await request(app).post('/api/auth/register').send(valid(override));
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(await User.countDocuments()).toBe(0);
  });

  test('400 for empty body', async () => {
    const res = await request(app).post('/api/auth/register').send({});
    expect(res.status).toBe(400);
  });

  test('400 for malformed JSON body', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name": "Jane", ');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Malformed JSON body' });
  });
});

describe('POST /api/auth/login', () => {
  test('success sets cookie and the cookie works on /me', async () => {
    await createUser({ email: 'a@example.com', password: 'Password123!' });
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email: 'A@example.com ', password: 'Password123!' });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('a@example.com');
    expect(res.body.user.password).toBeUndefined();
    expect(setCookie(res)).toMatch(/HttpOnly/i);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('a@example.com');
    expect(me.body.user.password).toBeUndefined();
  });

  test('wrong password and unknown email give the same 401 message', async () => {
    await createUser({ email: 'a@example.com', password: 'Password123!' });
    const wrong = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'WrongPassword1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe('Invalid email or password');
    expect(unknown.body.message).toBe(wrong.body.message);
    expect(setCookie(wrong)).toBeUndefined();
    expect(setCookie(unknown)).toBeUndefined();
  });

  test('deactivated user gets 403 and no cookie', async () => {
    await createUser({ email: 'off@example.com', password: 'Password123!', isActive: false });
    const res = await request(app).post('/api/auth/login').send({ email: 'off@example.com', password: 'Password123!' });
    expect(res.status).toBe(403);
    expect(setCookie(res)).toBeUndefined();
  });

  test('400 for missing fields and invalid email', async () => {
    expect((await request(app).post('/api/auth/login').send({})).status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ email: 'bad', password: 'x' })).status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ email: 'a@example.com' })).status).toBe(400);
  });
});

describe('POST /api/auth/logout and GET /api/auth/me', () => {
  test('logout clears cookie, then /me is 401', async () => {
    await createUser({ email: 'a@example.com', password: 'Password123!' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'Password123!' }).expect(200);
    await agent.get('/api/auth/me').expect(200);

    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect(out.body.message).toEqual(expect.any(String));
    expect(setCookie(out)).toMatch(/Expires=Thu, 01 Jan 1970/i);

    await agent.get('/api/auth/me').expect(401);
  });

  test('/me without cookie is 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('/me with tampered token is 401', async () => {
    const user = await createUser();
    const res = await request(app).get('/api/auth/me').set('Cookie', `${authCookie(user)}x`);
    expect(res.status).toBe(401);
  });

  test('/me with expired token is 401 mentioning expiry', async () => {
    const user = await createUser();
    const res = await request(app).get('/api/auth/me').set('Cookie', authCookie(user, { expiresIn: -10 }));
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired/i);
  });

  test('/me for a deleted user is 401', async () => {
    const user = await createUser();
    const cookie = authCookie(user);
    await User.deleteOne({ _id: user._id });
    const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(401);
  });

  test('/me for a deactivated user with a valid token is 403', async () => {
    const user = await createUser();
    const cookie = authCookie(user);
    await User.updateOne({ _id: user._id }, { isActive: false });
    const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  test('/me returns fresh data from the database', async () => {
    const user = await createUser({ name: 'Old Name' });
    const cookie = authCookie(user);
    await User.updateOne({ _id: user._id }, { name: 'New Name' });
    const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(res.body.user.name).toBe('New Name');
  });
});
