jest.setTimeout(60000);
const request = require('supertest');
const mongoose = require('mongoose');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const app = require('../src/app');
const Incident = require('../src/models/Incident');
const Comment = require('../src/models/Comment');
const Activity = require('../src/models/Activity');

let admin;
let eng;
let eng2;
const as = (u) => ({ Cookie: authCookie(u) });
const payload = (o = {}) => ({
  title: 'Server down',
  description: 'The primary server is not responding.',
  category: 'Infrastructure',
  ...o,
});
const mk = async (user, o = {}) => {
  const res = await request(app).post('/api/incidents').set(as(user)).send(payload(o));
  expect(res.status).toBe(201);
  return res.body.incident;
};
const acts = (id, action) => Activity.find({ incident: id, ...(action && { action }) }).sort({ createdAt: 1 });

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterAll(async () => {
  await db.disconnect();
});
beforeEach(async () => {
  admin = await createUser({ role: 'admin', name: 'Ada Admin' });
  eng = await createUser({ name: 'Eve Engineer' });
  eng2 = await createUser({ name: 'Ed Engineer' });
});
afterEach(async () => {
  await db.clear();
});

describe('authentication', () => {
  it('returns 401 on every route without a cookie', async () => {
    const id = new mongoose.Types.ObjectId().toString();
    const calls = [
      request(app).get('/api/incidents'),
      request(app).post('/api/incidents').send(payload()),
      request(app).get(`/api/incidents/${id}`),
      request(app).put(`/api/incidents/${id}`).send({}),
      request(app).delete(`/api/incidents/${id}`),
    ];
    for (const r of await Promise.all(calls)) expect(r.status).toBe(401);
  });
});

describe('POST /api/incidents', () => {
  it('creates an incident reported by the user, unassigned, with activity', async () => {
    const res = await request(app).post('/api/incidents').set(as(eng)).send(payload({ title: '  Padded title  ' }));
    expect(res.status).toBe(201);
    const i = res.body.incident;
    expect(i.incidentId).toMatch(/^INC-\d{4}$/);
    expect(i.title).toBe('Padded title');
    expect(i.status).toBe('Open');
    expect(i.priority).toBe('Medium');
    expect(i.assignedTo).toBeNull();
    expect(i.reportedBy).toEqual({ _id: eng._id.toString(), name: eng.name, email: eng.email, role: 'engineer' });
    expect(i.__v).toBeUndefined();
    expect(i.priorityRank).toBeUndefined();
    const a = await acts(i._id);
    expect(a).toHaveLength(1);
    expect(a[0].action).toBe('incident_created');
    expect(String(a[0].performedBy)).toBe(String(eng._id));
  });

  it.each([
    ['missing title', { title: undefined }],
    ['short title', { title: 'ab' }],
    ['short description', { description: 'short' }],
    ['invalid category', { category: 'Nope' }],
    ['invalid priority', { priority: 'Urgent' }],
    ['unknown key', { foo: 'bar' }],
    ['status on create', { status: 'Resolved' }],
    ['reportedBy', { reportedBy: '507f1f77bcf86cd799439011' }],
    ['incidentId', { incidentId: 'INC-9999' }],
    ['resolvedAt', { resolvedAt: new Date().toISOString() }],
  ])('rejects %s with 400', async (_n, over) => {
    const res = await request(app).post('/api/incidents').set(as(eng)).send(payload(over));
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('forbids engineers from passing assignedTo', async () => {
    const res = await request(app).post('/api/incidents').set(as(eng)).send(payload({ assignedTo: eng._id.toString() }));
    expect(res.status).toBe(403);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('lets admin assign on create and records assignment', async () => {
    const i = await mk(admin, { assignedTo: eng._id.toString(), priority: 'High' });
    expect(i.assignedTo._id).toBe(eng._id.toString());
    expect(i.priority).toBe('High');
    expect(await acts(i._id, 'assignment_changed')).toHaveLength(1);
  });

  it('rejects inactive or missing assignee on create', async () => {
    const off = await createUser({ isActive: false });
    let res = await request(app).post('/api/incidents').set(as(admin)).send(payload({ assignedTo: off._id.toString() }));
    expect(res.status).toBe(400);
    res = await request(app)
      .post('/api/incidents')
      .set(as(admin))
      .send(payload({ assignedTo: new mongoose.Types.ObjectId().toString() }));
    expect(res.status).toBe(404);
    res = await request(app).post('/api/incidents').set(as(admin)).send(payload({ assignedTo: 'abc' }));
    expect(res.status).toBe(400);
  });

  it('generates unique incidentIds under concurrency', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, (_, n) => request(app).post('/api/incidents').set(as(eng)).send(payload({ title: `Concurrent ${n}` }))));
    results.forEach((r) => expect(r.status).toBe(201));
    const ids = results.map((r) => r.body.incident.incidentId);
    expect(new Set(ids).size).toBe(12);
  });
});

describe('GET /api/incidents', () => {
  beforeEach(async () => {
    await mk(eng, { title: 'Alpha database outage', priority: 'Low', category: 'Database' });
    await mk(eng, { title: 'Bravo network flap (core)', priority: 'Critical', category: 'Networking' });
    await mk(admin, { title: 'Charlie app bug', priority: 'Medium', description: 'Contains the word needle here', assignedTo: eng._id.toString() });
    await mk(admin, { title: 'Delta disk full', priority: 'High', assignedTo: eng2._id.toString() });
  });
  const get = (qs, u = eng) => request(app).get(`/api/incidents${qs}`).set(as(u));

  it('paginates', async () => {
    const res = await get('?limit=3&page=2');
    expect(res.status).toBe(200);
    expect(res.body.incidents).toHaveLength(1);
    expect(res.body.pagination).toEqual({ page: 2, limit: 3, total: 4, pages: 2 });
    expect((await get('?limit=101')).status).toBe(400);
    expect((await get('?page=0')).status).toBe(400);
    for (const q of ['page=0x10', 'limit=1e2', 'page=%2B12', 'page=1.5', 'limit=2.0', 'page=-1', 'page=abc', 'limit=', 'page=007', 'page=%205', 'page=99999999999999999999']) {
      expect((await get(`?${q}`)).status).toBe(400);
    }
    const ok = await get('?page=1&limit=100');
    expect(ok.status).toBe(200);
    expect(ok.body.pagination).toMatchObject({ page: 1, limit: 100 });
    expect((await get('')).body.pagination).toMatchObject({ page: 1, limit: 10 });
  });

  it('defaults to newest first and supports asc', async () => {
    const d = (await get('')).body.incidents.map((i) => i.title);
    expect(d[0]).toBe('Delta disk full');
    const a = (await get('?order=asc')).body.incidents.map((i) => i.title);
    expect(a[0]).toBe('Alpha database outage');
  });

  it('sorts priority by severity, not alphabetically', async () => {
    const desc = (await get('?sort=priority&order=desc')).body.incidents.map((i) => i.priority);
    expect(desc).toEqual(['Critical', 'High', 'Medium', 'Low']);
    const asc = (await get('?sort=priority&order=asc')).body.incidents.map((i) => i.priority);
    expect(asc).toEqual(['Low', 'Medium', 'High', 'Critical']);
  });

  it('filters by status, priority, category', async () => {
    expect((await get('?priority=High')).body.incidents).toHaveLength(1);
    expect((await get('?category=Database')).body.incidents).toHaveLength(1);
    expect((await get('?status=Open')).body.pagination.total).toBe(4);
    expect((await get('?status=Closed')).body.pagination.total).toBe(0);
    expect((await get('?status=Bogus')).status).toBe(400);
  });

  it('filters assignedTo me / unassigned / id', async () => {
    const me = (await get('?assignedTo=me')).body.incidents;
    expect(me.map((i) => i.title)).toEqual(['Charlie app bug']);
    expect((await get('?assignedTo=unassigned')).body.pagination.total).toBe(2);
    expect((await get(`?assignedTo=${eng2._id}`)).body.incidents[0].title).toBe('Delta disk full');
    expect((await get('?assignedTo=garbage')).status).toBe(400);
  });

  it('searches title, description and incident id case-insensitively', async () => {
    expect((await get('?search=ALPHA')).body.incidents).toHaveLength(1);
    expect((await get('?search=needle')).body.incidents).toHaveLength(1);
    const code = (await get('?search=alpha')).body.incidents[0].incidentId;
    const byCode = await get(`?search=${code.toLowerCase()}`);
    expect(byCode.body.incidents.map((i) => i.incidentId)).toEqual([code]);
  });

  it('treats regex special characters literally', async () => {
    for (const s of ['(', '[', '.*', '\\', '$', '(core)']) {
      const res = await get(`?search=${encodeURIComponent(s)}`);
      expect(res.status).toBe(200);
    }
    expect((await get(`?search=${encodeURIComponent('(core)')}`)).body.incidents).toHaveLength(1);
    expect((await get(`?search=${encodeURIComponent('.*')}`)).body.incidents).toHaveLength(0);
  });

  it('rejects NoSQL operator injection and unknown params', async () => {
    expect((await get('?status[$ne]=x')).status).toBe(400);
    expect((await get('?assignedTo[$ne]=x')).status).toBe(400);
    expect((await get('?search[$regex]=.*')).status).toBe(400);
    expect((await get('?foo=bar')).status).toBe(400);
    expect((await get('?sort=reportedBy')).status).toBe(400);
  });

  it('populates user refs without sensitive fields', async () => {
    const i = (await get('?assignedTo=me')).body.incidents[0];
    expect(Object.keys(i.assignedTo).sort()).toEqual(['_id', 'email', 'name', 'role']);
    expect(Object.keys(i.reportedBy).sort()).toEqual(['_id', 'email', 'name', 'role']);
  });
});

describe('GET /api/incidents/:id', () => {
  it('gets by _id and by INC code, 404 and 400 otherwise', async () => {
    const i = await mk(eng);
    let res = await request(app).get(`/api/incidents/${i._id}`).set(as(eng2));
    expect(res.status).toBe(200);
    expect(res.body.incident.incidentId).toBe(i.incidentId);
    res = await request(app).get(`/api/incidents/${i.incidentId.toLowerCase()}`).set(as(eng2));
    expect(res.status).toBe(200);
    expect(res.body.incident._id).toBe(i._id);
    res = await request(app).get(`/api/incidents/${new mongoose.Types.ObjectId()}`).set(as(eng));
    expect(res.status).toBe(404);
    res = await request(app).get('/api/incidents/INC-9999').set(as(eng));
    expect(res.status).toBe(404);
    res = await request(app).get('/api/incidents/not-an-id').set(as(eng));
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/incidents/:id', () => {
  const put = (id, u, body) => request(app).put(`/api/incidents/${id}`).set(as(u)).send(body);

  it('lets an engineer edit an incident assigned to them', async () => {
    const i = await mk(admin, { assignedTo: eng._id.toString() });
    const res = await put(i.incidentId, eng, { title: 'New title here', status: 'In Progress' });
    expect(res.status).toBe(200);
    expect(res.body.incident.title).toBe('New title here');
    expect(res.body.incident.status).toBe('In Progress');
  });

  it("lets an assigned engineer repeat their own assignee as a no-op", async () => {
    const i = await mk(admin, { assignedTo: eng._id.toString() });
    const res = await put(i._id, eng, { title: 'Updated title', assignedTo: eng._id.toString() });
    expect(res.status).toBe(200);
    expect(res.body.incident.title).toBe('Updated title');
    expect(res.body.incident.assignedTo._id).toBe(eng._id.toString());
    expect(await acts(i._id, 'assignment_changed')).toHaveLength(1);
  });

  it("forbids an engineer editing someone else's or unassigned incident", async () => {
    const mine = await mk(eng);
    const other = await mk(admin, { assignedTo: eng2._id.toString() });
    expect((await put(mine._id, eng, { title: 'Hijack attempt' })).status).toBe(403);
    expect((await put(other._id, eng, { title: 'Hijack attempt' })).status).toBe(403);
    expect((await Incident.findById(other._id)).title).toBe('Server down');
  });

  it('forbids engineer reassignment, allows admin with activity', async () => {
    const i = await mk(admin, { assignedTo: eng._id.toString() });
    expect((await put(i._id, eng, { assignedTo: eng2._id.toString() })).status).toBe(403);
    expect((await put(i._id, eng, { assignedTo: null })).status).toBe(403);
    const res = await put(i._id, admin, { assignedTo: eng2._id.toString() });
    expect(res.status).toBe(200);
    expect(res.body.incident.assignedTo._id).toBe(eng2._id.toString());
    const a = await acts(i._id, 'assignment_changed');
    expect(a).toHaveLength(2); // create-time + reassign
    expect(a[1].previousValue).toBe('Eve Engineer');
    expect(a[1].newValue).toBe('Ed Engineer');
    expect(a[1].description).toMatch(/Eve Engineer.*Ed Engineer/);
  });

  it('unassigns with null', async () => {
    const i = await mk(admin, { assignedTo: eng._id.toString() });
    const res = await put(i._id, admin, { assignedTo: null });
    expect(res.status).toBe(200);
    expect(res.body.incident.assignedTo).toBeNull();
    const a = (await acts(i._id, 'assignment_changed')).pop();
    expect(a.newValue).toBeNull();
    expect(a.previousValue).toBe('Eve Engineer');
  });

  it('requires the assignee to exist and be active', async () => {
    const i = await mk(admin);
    const off = await createUser({ isActive: false });
    expect((await put(i._id, admin, { assignedTo: off._id.toString() })).status).toBe(400);
    expect((await put(i._id, admin, { assignedTo: new mongoose.Types.ObjectId().toString() })).status).toBe(404);
    expect((await Incident.findById(i._id)).assignedTo).toBeNull();
  });

  it('requires resolutionDetails to resolve, then sets resolvedAt and records incident_resolved', async () => {
    const i = await mk(admin);
    const bad = await put(i._id, admin, { status: 'Resolved' });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/Resolution details are required/);
    expect(await acts(i._id, 'incident_resolved')).toHaveLength(0);
    expect((await Incident.findById(i._id)).status).toBe('Open');

    const res = await put(i._id, admin, { status: 'Resolved', resolutionDetails: 'Restarted the service' });
    expect(res.status).toBe(200);
    expect(res.body.incident.resolvedAt).toEqual(expect.any(String));
    const a = await acts(i._id, 'incident_resolved');
    expect(a).toHaveLength(1);
    expect(a[0].previousValue).toBe('Open');
    expect(a[0].newValue).toBe('Resolved');
    expect(await acts(i._id, 'status_changed')).toHaveLength(0);
  });

  it('records closure as status_changed and requires details', async () => {
    const i = await mk(admin);
    expect((await put(i._id, admin, { status: 'Closed' })).status).toBe(400);
    expect((await put(i._id, admin, { status: 'Closed', resolutionDetails: 'Duplicate' })).status).toBe(200);
    const a = await acts(i._id, 'status_changed');
    expect(a).toHaveLength(1);
    expect(a[0].description).toBe('Status changed from Open to Closed');
  });

  it('clears resolvedAt on reopen', async () => {
    const i = await mk(admin);
    await put(i._id, admin, { status: 'Resolved', resolutionDetails: 'Fixed it' });
    const res = await put(i._id, admin, { status: 'Open' });
    expect(res.status).toBe(200);
    expect(res.body.incident.resolvedAt).toBeNull();
    const a = await acts(i._id, 'status_changed');
    expect(a[0].previousValue).toBe('Resolved');
    expect(a[0].newValue).toBe('Open');
  });

  it('requires fresh resolution details when re-resolving a reopened incident', async () => {
    const i = await mk(admin);
    await put(i._id, admin, { status: 'Resolved', resolutionDetails: 'First fix' });
    await put(i._id, admin, { status: 'Open' });
    const stale = await put(i._id, admin, { status: 'Resolved' });
    expect(stale.status).toBe(400);
    expect(stale.body.message).toMatch(/Resolution details are required/);
    expect((await Incident.findById(i._id)).status).toBe('Open');
    const blank = await put(i._id, admin, { status: 'Closed', resolutionDetails: '   ' });
    expect(blank.status).toBe(400);
    const ok = await put(i._id, admin, { status: 'Resolved', resolutionDetails: 'Second fix' });
    expect(ok.status).toBe(200);
    expect(ok.body.incident.resolutionDetails).toBe('Second fix');
  });

  it('still allows ordinary edits of a resolved incident and Resolved to Closed without new details', async () => {
    const i = await mk(admin);
    await put(i._id, admin, { status: 'Resolved', resolutionDetails: 'Fixed it' });
    expect((await put(i._id, admin, { title: 'Renamed after resolve' })).status).toBe(200);
    expect((await put(i._id, admin, { status: 'Closed' })).status).toBe(200);
  });

  it('records priority change with previous and new values, and keeps sort rank in sync', async () => {
    const i = await mk(admin, { priority: 'Low' });
    await mk(admin, { priority: 'High' });
    const res = await put(i._id, admin, { priority: 'Critical' });
    expect(res.status).toBe(200);
    const a = await acts(i._id, 'priority_changed');
    expect(a).toHaveLength(1);
    expect(a[0].previousValue).toBe('Low');
    expect(a[0].newValue).toBe('Critical');
    expect(a[0].description).toBe('Priority changed from Low to Critical');
    const list = await request(app).get('/api/incidents?sort=priority').set(as(admin));
    expect(list.body.incidents[0]._id).toBe(i._id);
  });

  it('records incident_updated listing changed fields', async () => {
    const i = await mk(admin);
    await put(i._id, admin, { title: 'Renamed incident', category: 'Security' });
    const a = await acts(i._id, 'incident_updated');
    expect(a).toHaveLength(1);
    expect(a[0].description).toMatch(/title/);
    expect(a[0].description).toMatch(/category/);
  });

  it('records nothing for a no-op update', async () => {
    const i = await mk(admin, { assignedTo: eng._id.toString() });
    const before = await Activity.countDocuments();
    const res = await put(i._id, admin, {
      title: i.title,
      priority: i.priority,
      status: 'Open',
      assignedTo: eng._id.toString(),
    });
    expect(res.status).toBe(200);
    expect((await put(i._id, admin, {})).status).toBe(200);
    expect(await Activity.countDocuments()).toBe(before);
  });

  it('records no activity for an invalid update', async () => {
    const i = await mk(admin);
    const before = await Activity.countDocuments();
    expect((await put(i._id, admin, { priority: 'High', title: 'x' })).status).toBe(400);
    expect((await put(i._id, admin, { priority: 'High', status: 'Resolved' })).status).toBe(400);
    expect(await Activity.countDocuments()).toBe(before);
    expect((await Incident.findById(i._id)).priority).toBe('Medium');
  });

  it('rejects immutable / unknown fields', async () => {
    const i = await mk(admin);
    for (const body of [{ incidentId: 'INC-9999' }, { reportedBy: eng._id.toString() }, { resolvedAt: new Date().toISOString() }, { priorityRank: 4 }]) {
      expect((await put(i._id, admin, body)).status).toBe(400);
    }
    expect((await Incident.findById(i._id)).incidentId).toBe(i.incidentId);
  });

  it('404 for missing, 400 for bad id', async () => {
    expect((await put(new mongoose.Types.ObjectId(), admin, { title: 'Anything' })).status).toBe(404);
    expect((await put('bad', admin, { title: 'Anything' })).status).toBe(400);
  });
});

describe('DELETE /api/incidents/:id', () => {
  it('is admin only', async () => {
    const i = await mk(eng);
    expect((await request(app).delete(`/api/incidents/${i._id}`).set(as(eng))).status).toBe(403);
    expect(await Incident.countDocuments()).toBe(1);
  });

  it('cascades comments and activities, scoped to that incident', async () => {
    const a = await mk(eng);
    const b = await mk(eng, { title: 'Other incident' });
    await Comment.create({ incident: a._id, author: eng._id, content: 'hi' });
    await Comment.create({ incident: b._id, author: eng._id, content: 'keep' });
    const res = await request(app).delete(`/api/incidents/${a.incidentId}`).set(as(admin));
    expect(res.status).toBe(200);
    expect(res.body.message).toEqual(expect.any(String));
    expect(await Incident.findById(a._id)).toBeNull();
    expect(await Comment.countDocuments({ incident: a._id })).toBe(0);
    expect(await Activity.countDocuments({ incident: a._id })).toBe(0);
    expect(await Comment.countDocuments({ incident: b._id })).toBe(1);
    expect(await Activity.countDocuments({ incident: b._id })).toBe(1);
  });

  it('404 for missing', async () => {
    expect((await request(app).delete(`/api/incidents/${new mongoose.Types.ObjectId()}`).set(as(admin))).status).toBe(404);
  });
});
