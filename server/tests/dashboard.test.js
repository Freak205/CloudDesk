const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const Incident = require('../src/models/Incident');
const Activity = require('../src/models/Activity');

let user;
let assignee;
const DAY = 24 * 3600 * 1000;
const get = (p) => request(app).get(p).set('Cookie', authCookie(user));
const utcDay = (offset) => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) + offset * DAY);
};
const iso = (d) => d.toISOString().slice(0, 10);

async function mk(fields, createdAt) {
  const doc = await Incident.create({
    title: 'Some incident',
    description: 'A sufficiently long description',
    category: 'Other',
    reportedBy: user._id,
    ...fields,
  });
  if (createdAt) await Incident.collection.updateOne({ _id: doc._id }, { $set: { createdAt } });
  return doc;
}

beforeAll(async () => { await db.connect(); await db.syncIndexes(); });
afterAll(db.disconnect);
beforeEach(async () => {
  await db.clear();
  user = await createUser({ name: 'Dash User' });
  assignee = await createUser({ name: 'Assignee' });
});

describe('auth and validation', () => {
  it('401 unauthenticated', async () => {
    for (const p of ['stats', 'activity', 'charts']) {
      expect((await request(app).get(`/api/dashboard/${p}`)).status).toBe(401);
    }
  });
  it('400 on invalid queries', async () => {
    for (const p of ['activity?limit=0', 'activity?limit=51', 'activity?limit=abc', 'charts?days=6', 'charts?days=91', 'charts?days=x']) {
      expect((await get(`/api/dashboard/${p}`)).status).toBe(400);
    }
  });
});

describe('empty database', () => {
  it('returns zeros', async () => {
    expect((await get('/api/dashboard/stats')).body.stats).toEqual({
      total: 0, open: 0, inProgress: 0, resolved: 0, closed: 0, critical: 0, unassigned: 0,
    });
    expect((await get('/api/dashboard/activity')).body).toEqual({ activities: [] });
    const c = (await get('/api/dashboard/charts')).body;
    expect(c.byPriority).toEqual([
      { name: 'Low', value: 0 }, { name: 'Medium', value: 0 }, { name: 'High', value: 0 }, { name: 'Critical', value: 0 },
    ]);
    expect(c.byStatus.map((s) => s.value)).toEqual([0, 0, 0, 0]);
    expect(c.creationTrend).toHaveLength(14);
    expect(c.creationTrend.every((d) => d.count === 0)).toBe(true);
    expect(c.resolutionTrend.every((d) => d.count === 0)).toBe(true);
  });
});

describe('with data', () => {
  beforeEach(async () => {
    await mk({ priority: 'Critical' }); // open critical, unassigned
    await mk({ priority: 'Critical', status: 'In Progress', assignedTo: assignee._id });
    await mk({ priority: 'Critical', status: 'Resolved', resolutionDetails: 'fixed', assignedTo: assignee._id });
    await mk({ priority: 'High', status: 'Closed', resolutionDetails: 'done' });
    await mk({ priority: 'Low', assignedTo: assignee._id });
    await mk({ priority: 'Medium' });
  });

  it('computes exact stats', async () => {
    const res = await get('/api/dashboard/stats');
    expect(res.status).toBe(200);
    expect(res.body.stats).toEqual({
      total: 6, open: 3, inProgress: 1, resolved: 1, closed: 1, critical: 2, unassigned: 2, // only Open/In Progress incidents without an assignee; finished ones need no owner
    });
  });

  it('computes charts with enum order and zero counts', async () => {
    const c = (await get('/api/dashboard/charts')).body;
    expect(c.byPriority).toEqual([
      { name: 'Low', value: 1 }, { name: 'Medium', value: 1 }, { name: 'High', value: 1 }, { name: 'Critical', value: 3 },
    ]);
    expect(c.byStatus).toEqual([
      { name: 'Open', value: 3 }, { name: 'In Progress', value: 1 }, { name: 'Resolved', value: 1 }, { name: 'Closed', value: 1 },
    ]);
    // all created today, resolved today (resolvedAt auto-set)
    const today = iso(utcDay(0));
    expect(c.creationTrend).toHaveLength(14);
    expect(c.creationTrend[13]).toEqual({ date: today, count: 6 });
    expect(c.resolutionTrend[13]).toEqual({ date: today, count: 2 });
    expect(c.creationTrend.slice(0, 13).every((d) => d.count === 0)).toBe(true);
  });

  it('zero-fills trend windows with correct dates and boundaries', async () => {
    await Incident.collection.updateMany({}, { $set: { createdAt: utcDay(0) } });
    const sample = await Incident.find().limit(3);
    await Incident.collection.updateOne({ _id: sample[0]._id }, { $set: { createdAt: new Date(utcDay(-3).getTime() + 5 * 3600 * 1000) } });
    await Incident.collection.updateOne({ _id: sample[1]._id }, { $set: { createdAt: new Date(utcDay(-7).getTime() - 1) } }); // outside 7-day window
    await Incident.collection.updateOne({ _id: sample[2]._id }, { $set: { createdAt: utcDay(-6) } }); // first day of window

    const c = (await get('/api/dashboard/charts?days=7')).body;
    expect(c.creationTrend.map((d) => d.date)).toEqual([-6, -5, -4, -3, -2, -1, 0].map((o) => iso(utcDay(o))));
    expect(c.creationTrend.map((d) => d.count)).toEqual([1, 0, 0, 1, 0, 0, 3]);
    expect(c.byPriority.reduce((a, b) => a + b.value, 0)).toBe(6); // distributions are not windowed

    const resolved = await Incident.find({ status: { $in: ['Resolved', 'Closed'] } });
    await Incident.collection.updateOne({ _id: resolved[0]._id }, { $set: { resolvedAt: utcDay(-2) } });
    const r = (await get('/api/dashboard/charts?days=7')).body;
    expect(r.resolutionTrend.map((d) => d.count)).toEqual([0, 0, 0, 0, 1, 0, 1]);
  });

  it('days up to 90 produces full window', async () => {
    const c = (await get('/api/dashboard/charts?days=90')).body;
    expect(c.creationTrend).toHaveLength(90);
    expect(c.resolutionTrend).toHaveLength(90);
    expect(c.creationTrend[0].date).toBe(iso(utcDay(-89)));
  });
});

describe('GET /dashboard/activity', () => {
  it('orders newest first, honours limit, populates refs', async () => {
    const inc = await mk({});
    for (let i = 1; i <= 12; i++) {
      await Activity.create({
        incident: inc._id, performedBy: user._id, action: 'incident_updated', description: `act ${i}`,
        createdAt: new Date(Date.UTC(2025, 0, i)),
      });
    }
    let res = await get('/api/dashboard/activity');
    expect(res.status).toBe(200);
    expect(res.body.activities).toHaveLength(10);
    expect(res.body.activities[0].description).toBe('act 12');
    expect(res.body.activities[9].description).toBe('act 3');
    expect(res.body.activities[0].incident).toMatchObject({ _id: String(inc._id), incidentId: inc.incidentId, title: 'Some incident' });
    expect(res.body.activities[0].performedBy).toMatchObject({ _id: String(user._id), name: 'Dash User', role: 'engineer' });
    expect(res.body.activities[0].performedBy.password).toBeUndefined();

    res = await get('/api/dashboard/activity?limit=3');
    expect(res.body.activities.map((a) => a.description)).toEqual(['act 12', 'act 11', 'act 10']);
    res = await get('/api/dashboard/activity?limit=50');
    expect(res.body.activities).toHaveLength(12);
  });
});
