const request = require('supertest');
const app = require('../src/app');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const Incident = require('../src/models/Incident');
const Activity = require('../src/models/Activity');
const Comment = require('../src/models/Comment');

let user;
let other;
let incident;

const mkIncident = (reportedBy) =>
  Incident.create({ title: 'Disk full', description: 'Disk is full on host', category: 'Infrastructure', reportedBy });

beforeAll(async () => { await db.connect(); await db.syncIndexes(); });
afterAll(db.disconnect);
beforeEach(async () => {
  await db.clear();
  user = await createUser({ name: 'Alice Eng' });
  other = await createUser({ name: 'Bob Eng' });
  incident = await mkIncident(user._id);
});

const post = (id, body, u = user) => request(app).post(`/api/incidents/${id}/comments`).set('Cookie', authCookie(u)).send(body);

describe('comments', () => {
  it('requires auth', async () => {
    expect((await request(app).get(`/api/incidents/${incident._id}/comments`)).status).toBe(401);
    expect((await request(app).post(`/api/incidents/${incident._id}/comments`).send({ content: 'x' })).status).toBe(401);
    expect((await request(app).get(`/api/incidents/${incident._id}/activity`)).status).toBe(401);
  });

  it('adds a comment with populated author, any authed user', async () => {
    const res = await post(incident._id, { content: '  hello  ' }, other);
    expect(res.status).toBe(201);
    expect(res.body.comment.content).toBe('hello');
    expect(res.body.comment.author).toMatchObject({ _id: String(other._id), name: 'Bob Eng', role: 'engineer' });
    expect(res.body.comment.author.password).toBeUndefined();
  });

  it('lists oldest first with pagination', async () => {
    for (const c of ['first', 'second', 'third']) {
      await post(incident._id, { content: c });
    }
    const res = await request(app).get(`/api/incidents/${incident._id}/comments`).set('Cookie', authCookie(user));
    expect(res.status).toBe(200);
    expect(res.body.comments.map((c) => c.content)).toEqual(['first', 'second', 'third']);
    expect(res.body.pagination).toEqual({ page: 1, limit: 50, total: 3, pages: 1 });
    expect(res.body.comments[0].author.name).toBe('Alice Eng');

    const p2 = await request(app).get(`/api/incidents/${incident._id}/comments?limit=2&page=2`).set('Cookie', authCookie(user));
    expect(p2.body.comments.map((c) => c.content)).toEqual(['third']);
    expect(p2.body.pagination).toEqual({ page: 2, limit: 2, total: 3, pages: 2 });
  });

  it('validates content and rejects unknown keys', async () => {
    expect((await post(incident._id, { content: '   ' })).status).toBe(400);
    expect((await post(incident._id, {})).status).toBe(400);
    expect((await post(incident._id, { content: 'x'.repeat(2001) })).status).toBe(400);
    expect((await post(incident._id, { content: 'ok', author: String(other._id) })).status).toBe(400);
    expect((await post(incident._id, { content: 'x'.repeat(2000) })).status).toBe(201);
    expect(await Comment.countDocuments()).toBe(1);
  });

  it('handles unknown and invalid incident ids', async () => {
    expect((await post('64b000000000000000000000', { content: 'hi' })).status).toBe(404);
    expect((await post('INC-9999', { content: 'hi' })).status).toBe(404);
    expect((await post('not-an-id', { content: 'hi' })).status).toBe(400);
    const res = await request(app).get('/api/incidents/bogus/comments').set('Cookie', authCookie(user));
    expect(res.status).toBe(400);
    const act = await request(app).get('/api/incidents/bogus/activity').set('Cookie', authCookie(user));
    expect(act.status).toBe(400);
  });

  it('works with the INC code', async () => {
    const res = await post(incident.incidentId, { content: 'via code' });
    expect(res.status).toBe(201);
    expect(res.body.comment.incident).toBe(String(incident._id));
    const list = await request(app).get(`/api/incidents/${incident.incidentId.toLowerCase()}/comments`).set('Cookie', authCookie(user));
    expect(list.body.comments).toHaveLength(1);
  });

  it('records comment_added activity and lists activity newest first', async () => {
    await post(incident._id, { content: 'a'.repeat(150) });
    await post(incident._id, { content: 'short one' }, other);
    const acts = await Activity.find({ incident: incident._id }).sort({ _id: 1 });
    expect(acts).toHaveLength(2);
    expect(acts[0].action).toBe('comment_added');
    expect(acts[0].newValue).toHaveLength(103);

    const res = await request(app).get(`/api/incidents/${incident._id}/activity`).set('Cookie', authCookie(user));
    expect(res.status).toBe(200);
    expect(res.body.activities.map((a) => a.newValue)).toEqual(['short one', `${'a'.repeat(100)}...`]);
    expect(res.body.activities[0].performedBy).toMatchObject({ name: 'Bob Eng', role: 'engineer' });
    expect(res.body.pagination).toEqual({ page: 1, limit: 50, total: 2, pages: 1 });

    const lim = await request(app).get(`/api/incidents/${incident._id}/activity?limit=1`).set('Cookie', authCookie(user));
    expect(lim.body.activities).toHaveLength(1);
    expect(lim.body.pagination.pages).toBe(2);
  });

  it('does not record activity when the comment fails validation', async () => {
    await post(incident._id, { content: '' });
    expect(await Activity.countDocuments()).toBe(0);
  });
});
