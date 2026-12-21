const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const Incident = require('../src/models/Incident');

const DAY = 24 * 3600 * 1000;
let user;
const get = (p) => request(app).get(p).set('Cookie', authCookie(user));
const utcDay = (offset) => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) + offset * DAY);
};
const iso = (d) => d.toISOString().slice(0, 10);
const sum = (arr) => arr.reduce((a, b) => a + b.count, 0);

// Seeds an incident then overwrites createdAt (and resolvedAt) directly in the collection.
async function seed({ ageDays, resolvedAgeDays }) {
  const resolved = resolvedAgeDays !== undefined;
  const doc = await Incident.create({
    title: 'Window incident', description: 'A sufficiently long description', category: 'Other', reportedBy: user._id,
    ...(resolved && { status: 'Resolved', resolutionDetails: 'fixed' }),
  });
  const $set = { createdAt: new Date(utcDay(-ageDays).getTime() + 3600 * 1000) };
  if (resolved) $set.resolvedAt = new Date(utcDay(-resolvedAgeDays).getTime() + 3600 * 1000);
  await Incident.collection.updateOne({ _id: doc._id }, { $set });
}

beforeAll(async () => { await db.connect(); await db.syncIndexes(); });
afterAll(db.disconnect);
beforeEach(async () => {
  await db.clear();
  user = await createUser({ name: 'Window User' });
});

describe('days validation', () => {
  it.each(['6', '91', 'abc', '7.5', '0', '-1'])('days=%s -> 400', async (d) => {
    expect((await get(`/api/dashboard/charts?days=${d}`)).status).toBe(400);
  });
  it('defaults to 14', async () => {
    const c = (await get('/api/dashboard/charts')).body;
    expect(c.creationTrend).toHaveLength(14);
  });
});

describe.each([7, 14, 30, 90])('window of %i days', (days) => {
  it('is zero-filled, oldest to newest, with exactly `days` entries', async () => {
    const c = (await get(`/api/dashboard/charts?days=${days}`)).body;
    for (const series of [c.creationTrend, c.resolutionTrend]) {
      expect(series).toHaveLength(days);
      expect(series.every((d) => d.count === 0)).toBe(true);
    }
    expect(c.creationTrend[0].date).toBe(iso(utcDay(-(days - 1))));
    expect(c.creationTrend[days - 1].date).toBe(iso(utcDay(0)));
    const dates = c.creationTrend.map((d) => d.date);
    expect([...dates].sort()).toEqual(dates);
  });
});

describe('window exclusion', () => {
  beforeEach(async () => {
    await seed({ ageDays: 0 });
    await seed({ ageDays: 6, resolvedAgeDays: 5 });   // inside every window
    await seed({ ageDays: 20, resolvedAgeDays: 10 });  // outside 7 only (created 14, 30, 90; resolved 14+)
    await seed({ ageDays: 45, resolvedAgeDays: 40 });  // 90 only
    await seed({ ageDays: 120, resolvedAgeDays: 100 }); // outside all
  });

  it('counts shrink with shorter windows', async () => {
    const totals = {};
    for (const d of [7, 14, 30, 90]) {
      const c = (await get(`/api/dashboard/charts?days=${d}`)).body;
      totals[d] = [sum(c.creationTrend), sum(c.resolutionTrend)];
    }
    expect(totals[7]).toEqual([2, 1]);
    expect(totals[14]).toEqual([2, 2]);
    expect(totals[30]).toEqual([3, 2]);
    expect(totals[90]).toEqual([4, 3]);
  });

  it('90-day window places items on the correct dates', async () => {
    const c = (await get('/api/dashboard/charts?days=90')).body;
    const byDate = Object.fromEntries(c.creationTrend.map((d) => [d.date, d.count]));
    expect(byDate[iso(utcDay(0))]).toBe(1);
    expect(byDate[iso(utcDay(-6))]).toBe(1);
    expect(byDate[iso(utcDay(-20))]).toBe(1);
    expect(byDate[iso(utcDay(-45))]).toBe(1);
    const res = Object.fromEntries(c.resolutionTrend.map((d) => [d.date, d.count]));
    expect(res[iso(utcDay(-40))]).toBe(1);
    expect(res[iso(utcDay(-100))]).toBeUndefined();
  });

  it('distribution charts are not windowed', async () => {
    const c = (await get('/api/dashboard/charts?days=7')).body;
    expect(c.byStatus.reduce((a, b) => a + b.value, 0)).toBe(5);
  });
});
