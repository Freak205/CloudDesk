jest.setTimeout(60000);
const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');

// This file starts with NO database connection on purpose.
describe('without a database connection', () => {
  it('GET /api/health returns 503 degraded', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', database: 'disconnected' });
  });

  it.each([
    ['get', '/api/incidents'],
    ['get', '/api/users/assignable'],
    ['get', '/api/dashboard/summary'],
    ['post', '/api/auth/login'],
    ['get', '/api/auth/me'],
  ])('%s %s fails fast with 503 JSON', async (method, url) => {
    const started = Date.now();
    const res = await request(app)[method](url);
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/Database is unavailable/);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('unknown route still returns 404 JSON', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.success).toBe(false);
  });
});

describe('with a database connection', () => {
  beforeAll(() => db.connect());
  afterAll(() => db.disconnect());

  it('GET /api/health returns ok/connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('API routes are reachable again (401 without cookie, not 503)', async () => {
    expect((await request(app).get('/api/incidents')).status).toBe(401);
  });
});

describe('after the database goes away', () => {
  it('health flips back to 503', async () => {
    await db.connect();
    await db.disconnect();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.database).toBe('disconnected');
  });
});
