jest.setTimeout(60000);
const express = require('express');
const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const { assertProductionConfig } = require('../src/config/env');
const { makeLimiter } = require('../src/middleware/rateLimiters');

const withEnv = (vars, fn) => {
  const saved = {};
  for (const k of Object.keys(vars)) saved[k] = process.env[k];
  Object.assign(process.env, vars);
  try {
    let out;
    jest.isolateModules(() => {
      out = fn();
    });
    return out;
  } finally {
    for (const k of Object.keys(vars)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
};

describe('assertProductionConfig', () => {
  const good = {
    NODE_ENV: 'production',
    JWT_SECRET: 'x'.repeat(40),
    MONGODB_URI: 'mongodb+srv://u:p@cluster0.example.mongodb.net/clouddesk',
  };
  test('accepts a sane production config and ignores non-production', () => {
    expect(() => assertProductionConfig(good)).not.toThrow();
    expect(() => assertProductionConfig({ NODE_ENV: 'development' })).not.toThrow();
  });
  test.each([
    [{ JWT_SECRET: undefined }, /JWT_SECRET must be set/],
    [{ JWT_SECRET: 'short-secret' }, /at least 32/],
    [{ JWT_SECRET: '<replace-with-long-random-secret>' }, /placeholder/],
    [{ JWT_SECRET: 'your-secret-goes-here-please-change-it' }, /placeholder/],
    [{ MONGODB_URI: undefined }, /MONGODB_URI must be set/],
    [{ MONGODB_URI: '<your-mongodb-connection-string>' }, /real mongodb/],
    [{ MONGODB_URI: 'postgres://u:p@host/db' }, /real mongodb/],
  ])('rejects %j', (patch, re) => {
    expect(() => assertProductionConfig({ ...good, ...patch })).toThrow(re);
  });
});

describe('TRUST_PROXY parsing', () => {
  const parse = (v) =>
    withEnv({ TRUST_PROXY: v }, () => require('../src/config/env').TRUST_PROXY);
  test('off by default and for false/0', () => {
    const saved = process.env.TRUST_PROXY;
    delete process.env.TRUST_PROXY;
    let out;
    jest.isolateModules(() => {
      out = require('../src/config/env').TRUST_PROXY;
    });
    if (saved !== undefined) process.env.TRUST_PROXY = saved;
    expect(out).toBe(false);
    expect(parse('false')).toBe(false);
    expect(parse('0')).toBe(false);
  });
  test('number of hops; "true" is capped to 1 hop', () => {
    expect(parse('1')).toBe(1);
    expect(parse('2')).toBe(2);
    expect(parse('true')).toBe(1);
    expect(parse('loopback')).toBe('loopback');
  });
  test('app does not trust proxy by default', () => {
    expect(app.get('trust proxy')).toBeFalsy();
  });
});

describe('error responses', () => {
  const run = (nodeEnv, err) =>
    withEnv({ NODE_ENV: nodeEnv }, () => {
      const { errorHandler } = require('../src/middleware/errorMiddleware');
      const a = express();
      a.get('/boom', (_req, _res, next) => next(err));
      a.use(errorHandler);
      return request(a).get('/boom');
    });
  const logSpy = () => jest.spyOn(console, 'error').mockImplementation(() => {});

  test('no stack and generic message in production', async () => {
    const spy = logSpy();
    const res = await run('production', new Error('secret internals mongodb://u:pw@h/db'));
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Internal Server Error');
    expect(res.body.stack).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/internals|pw@/);
  });
  test('no stack under test; stack only when NODE_ENV is development', async () => {
    const t = await run('test', Object.assign(new Error('x'), { statusCode: 400 }));
    expect(t.body.stack).toBeUndefined();
    const spy = logSpy();
    const d = await run('development', new Error('x'));
    spy.mockRestore();
    expect(typeof d.body.stack).toBe('string');
  });
  test('production unknown route and 4xx never include a stack', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.body.stack).toBeUndefined();
  });
});

describe('cookie flags', () => {
  test('production cookie is httpOnly, SameSite=Lax, Secure, with an expiry', () => {
    const res = { cookie: jest.fn() };
    withEnv({ NODE_ENV: 'production', JWT_EXPIRES_IN: '1h' }, () => {
      require('../src/services/tokenService').setAuthCookie(res, 'tok');
    });
    const [name, value, opts] = res.cookie.mock.calls[0];
    expect(name).toBe('clouddesk_token');
    expect(value).toBe('tok');
    expect(opts).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 3600000 });
  });
  test('tokens with algorithm none are rejected', async () => {
    await db.connect();
    try {
      const u = await createUser();
      const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const forged = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: String(u._id), tv: 0 })}.`;
      const res = await request(app).get('/api/auth/me').set('Cookie', `clouddesk_token=${forged}`);
      expect(res.status).toBe(401);
    } finally {
      await db.disconnect();
    }
  });
});

describe('CORS and Helmet', () => {
  test('only CLIENT_URL is allowed, with credentials', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const other = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(other.headers['access-control-allow-origin']).not.toBe('*');
  });
  test('helmet headers present and x-powered-by hidden', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('rate limiting', () => {
  test('limiter returns 429 JSON after the limit', async () => {
    const a = express();
    a.put('/p', makeLimiter({ limit: 2, skip: () => false }), (_req, res) => res.json({ ok: true }));
    expect((await request(a).put('/p')).status).toBe(200);
    expect((await request(a).put('/p')).status).toBe(200);
    const res = await request(a).put('/p');
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ success: false, message: 'Too many attempts. Please try again later.' });
  });
});

describe('NoSQL injection and filter validation', () => {
  let admin;
  beforeAll(async () => {
    await db.connect();
    await db.syncIndexes();
  });
  afterAll(() => db.disconnect());
  beforeEach(async () => {
    await db.clear();
    admin = await createUser({ role: 'admin', email: 'admin@example.com' });
    await createUser({ role: 'engineer', email: 'eng@example.com' });
  });

  test('operator objects in login/register bodies are rejected', async () => {
    let res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    res = await request(app).post('/api/auth/login').send({ email: 'admin@example.com', password: { $ne: 'x' } });
    expect(res.status).toBe(400);
    res = await request(app).post('/api/auth/register').send({ name: 'Eve Eve', email: { $ne: null }, password: 'supersecret1' });
    expect(res.status).toBe(400);
  });

  test('operator objects in query strings are rejected or inert', async () => {
    const c = authCookie(admin);
    for (const q of ['role[$ne]=admin', 'search[$regex]=.*', 'isActive[$ne]=true', 'role=admin%27%7C%7C%271']) {
      const res = await request(app).get(`/api/users?${q}`).set('Cookie', c);
      // Express 5's simple query parser keeps "role[$ne]" as a literal unknown key: never an operator.
      expect([200, 400]).toContain(res.status);
      if (res.status === 200) expect(res.body.users.length).toBe(2); // filter ignored, not injected
    }
  });

  test('search is treated as literal text, not a regex', async () => {
    const res = await request(app).get('/api/users?search=.*').set('Cookie', authCookie(admin));
    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(0); // '.*' is escaped, so it matches nothing
  });

  test('operator in id path param is a 400', async () => {
    const res = await request(app).get('/api/users/%7B%22%24ne%22%3A1%7D').set('Cookie', authCookie(admin));
    expect(res.status).toBe(400);
  });
});

describe('general rate limiter', () => {
  it('answers 429 with a JSON body, not plain text', async () => {
    const express = require('express');
    const request = require('supertest');
    const { makeLimiter } = require('../src/middleware/rateLimiters');
    const app = express();
    app.use(makeLimiter({ limit: 1, skip: () => false, message: 'Too many requests. Please wait a moment and try again.' }));
    app.get('/x', (_req, res) => res.json({ ok: true }));
    await request(app).get('/x').expect(200);
    const res = await request(app).get('/x');
    expect(res.status).toBe(429);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body).toEqual({ success: false, message: 'Too many requests. Please wait a moment and try again.' });
  });
});
