jest.setTimeout(60000);
const express = require('express');
const request = require('supertest');
const db = require('./helpers/db');
const User = require('../src/models/User');
const { createUser, authCookie } = require('./helpers/auth');
const { protect, requireAdmin, requireRole } = require('../src/middleware/authMiddleware');
const { notFound, errorHandler } = require('../src/middleware/errorMiddleware');
const jwt = require('jsonwebtoken');

// Minimal app so the middleware is tested independently of any feature routes.
const mini = express();
mini.use(require('cookie-parser')());
mini.get('/any', protect, (req, res) => res.json({ role: req.user.role }));
mini.get('/admin', protect, requireAdmin, (_req, res) => res.json({ ok: true }));
mini.get('/eng', protect, requireRole('engineer'), (_req, res) => res.json({ ok: true }));
mini.get('/unprotected-admin', requireAdmin, (_req, res) => res.json({ ok: true }));
mini.use(notFound);
mini.use(errorHandler);

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(() => db.clear());
afterAll(() => db.disconnect());

describe('protect', () => {
  test('401 without cookie', async () => {
    expect((await request(mini).get('/any')).status).toBe(401);
  });

  test('passes with valid cookie and loads the user', async () => {
    const user = await createUser();
    const res = await request(mini).get('/any').set('Cookie', authCookie(user));
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('engineer');
  });

  test('401 for token signed with another secret', async () => {
    const user = await createUser();
    const bad = jwt.sign({ sub: String(user._id) }, 'some-other-secret');
    const res = await request(mini).get('/any').set('Cookie', `clouddesk_token=${bad}`);
    expect(res.status).toBe(401);
  });

  test('401 for expired token', async () => {
    const user = await createUser();
    const res = await request(mini).get('/any').set('Cookie', authCookie(user, { expiresIn: -10 }));
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired/i);
  });

  test('role is not taken from the token (extra claims ignored)', async () => {
    const user = await createUser({ role: 'engineer' });
    const forged = jwt.sign({ sub: String(user._id), role: 'admin' }, process.env.JWT_SECRET);
    const res = await request(mini).get('/admin').set('Cookie', `clouddesk_token=${forged}`);
    expect(res.status).toBe(403);
  });
});

describe('requireAdmin / requireRole', () => {
  test('403 for engineer, 200 for admin', async () => {
    const eng = await createUser({ role: 'engineer' });
    const admin = await createUser({ role: 'admin' });
    expect((await request(mini).get('/admin').set('Cookie', authCookie(eng))).status).toBe(403);
    expect((await request(mini).get('/admin').set('Cookie', authCookie(admin))).status).toBe(200);
  });

  test('requireRole allows listed role only', async () => {
    const eng = await createUser({ role: 'engineer' });
    const admin = await createUser({ role: 'admin' });
    expect((await request(mini).get('/eng').set('Cookie', authCookie(eng))).status).toBe(200);
    expect((await request(mini).get('/eng').set('Cookie', authCookie(admin))).status).toBe(403);
  });

  test('401 when used without protect', async () => {
    expect((await request(mini).get('/unprotected-admin')).status).toBe(401);
  });

  test('demoting an admin in the DB takes effect immediately with the same token', async () => {
    const admin = await createUser({ role: 'admin' });
    const cookie = authCookie(admin);
    expect((await request(mini).get('/admin').set('Cookie', cookie)).status).toBe(200);
    await User.updateOne({ _id: admin._id }, { role: 'engineer' });
    expect((await request(mini).get('/admin').set('Cookie', cookie)).status).toBe(403);
  });

  test('promoting an engineer in the DB takes effect immediately', async () => {
    const user = await createUser({ role: 'engineer' });
    const cookie = authCookie(user);
    expect((await request(mini).get('/admin').set('Cookie', cookie)).status).toBe(403);
    await User.updateOne({ _id: user._id }, { role: 'admin' });
    expect((await request(mini).get('/admin').set('Cookie', cookie)).status).toBe(200);
  });

  test('deactivating a user blocks their existing token with 403', async () => {
    const user = await createUser();
    const cookie = authCookie(user);
    await User.updateOne({ _id: user._id }, { isActive: false });
    expect((await request(mini).get('/any').set('Cookie', cookie)).status).toBe(403);
  });
});

describe('cookie options', () => {
  const fakeRes = () => {
    const calls = [];
    return { calls, cookie: (...a) => calls.push(['cookie', ...a]), clearCookie: (...a) => calls.push(['clear', ...a]) };
  };
  const loadTokenService = (nodeEnv) => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = nodeEnv;
    let svc;
    jest.isolateModules(() => {
      svc = require('../src/services/tokenService');
    });
    process.env.NODE_ENV = previous;
    return svc;
  };

  test('production sets Secure, httpOnly and SameSite=lax', () => {
    const svc = loadTokenService('production');
    const res = fakeRes();
    svc.setAuthCookie(res, 'tok');
    svc.clearAuthCookie(res);
    for (const [, , , opts] of res.calls.filter((c) => c[0] === 'cookie')) {
      expect(opts).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
    }
    expect(res.calls.find((c) => c[0] === 'clear')[2]).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
  });

  test('test env does not set Secure', () => {
    const svc = loadTokenService('test');
    const res = fakeRes();
    svc.setAuthCookie(res, 'tok');
    expect(res.calls[0][3]).toMatchObject({ httpOnly: true, secure: false, sameSite: 'lax' });
  });
});
