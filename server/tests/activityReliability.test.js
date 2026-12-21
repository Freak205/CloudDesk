const request = require('supertest');
const mongoose = require('mongoose');
const { MongoServerError } = require('mongodb');
const app = require('../src/app');
const db = require('./helpers/db');
const { createUser, authCookie } = require('./helpers/auth');
const Incident = require('../src/models/Incident');
const Activity = require('../src/models/Activity');
const Comment = require('../src/models/Comment');
const { supportsTransactions } = require('../src/utils/transaction');

jest.setTimeout(120000);

let admin;
const as = () => ({ Cookie: authCookie(admin) });
const payload = { title: 'Disk full', description: 'Disk is full on host', category: 'Infrastructure' };
const mkIncident = () => Incident.create({ ...payload, reportedBy: admin._id });
const counts = async () => ({
  incidents: await Incident.countDocuments(),
  activities: await Activity.countDocuments(),
  comments: await Comment.countDocuments(),
});
const failActivity = (times = 1) => {
  const spy = jest.spyOn(Activity, 'create');
  for (let i = 0; i < times; i++) spy.mockRejectedValueOnce(new Error('activity write exploded'));
  return spy;
};

afterEach(() => jest.restoreAllMocks());

describe('replica set (transactions available)', () => {
  beforeAll(async () => { await db.connectReplSet(); await db.syncIndexes(); });
  afterAll(db.disconnect);
  beforeEach(async () => {
    await db.clear();
    admin = await createUser({ role: 'admin', name: 'Root Admin' });
  });

  it('detects transaction support', async () => {
    expect(await supportsTransactions()).toBe(true);
  });

  it('create: activity failure -> 500 and nothing persisted', async () => {
    failActivity();
    const res = await request(app).post('/api/incidents').set(as()).send(payload);
    expect(res.status).toBe(500);
    expect(res.body.message).toMatch(/could not be fully recorded/i);
    expect(await counts()).toEqual({ incidents: 0, activities: 0, comments: 0 });
  });

  it('create: success commits incident and activity; retry after failure yields no duplicates', async () => {
    failActivity();
    expect((await request(app).post('/api/incidents').set(as()).send(payload)).status).toBe(500);
    const ok = await request(app).post('/api/incidents').set(as()).send(payload);
    expect(ok.status).toBe(201);
    expect(await counts()).toEqual({ incidents: 1, activities: 1, comments: 0 });
    const act = await Activity.findOne();
    expect(act.action).toBe('incident_created');
    expect(String(act.incident)).toBe(ok.body.incident._id);
  });

  it('create with assignee: second activity failure rolls back the first too', async () => {
    const eng = await createUser({ name: 'Eng One' });
    const spy = jest.spyOn(Activity, 'create');
    const real = spy.getMockImplementation();
    spy.mockImplementationOnce((...a) => Activity.base.Model.create.apply(Activity, a)); // first passes through
    spy.mockRejectedValueOnce(new Error('second activity failed'));
    void real;
    const res = await request(app).post('/api/incidents').set(as()).send({ ...payload, assignedTo: String(eng._id) });
    expect(res.status).toBe(500);
    expect(await counts()).toEqual({ incidents: 0, activities: 0, comments: 0 });
  });

  it('update: activity failure -> 500 and incident unchanged', async () => {
    const inc = await mkIncident();
    failActivity();
    const res = await request(app).put(`/api/incidents/${inc._id}`).set(as())
      .send({ status: 'Resolved', resolutionDetails: 'fixed' });
    expect(res.status).toBe(500);
    const after = await Incident.findById(inc._id);
    expect(after.status).toBe('Open');
    expect(after.resolvedAt).toBeNull();
    expect(after.resolutionDetails).toBe('');
    expect(await Activity.countDocuments()).toBe(0);
  });

  it('update: success commits both; failed attempt then retry records exactly one activity', async () => {
    const inc = await mkIncident();
    failActivity();
    const body = { status: 'In Progress' };
    expect((await request(app).put(`/api/incidents/${inc._id}`).set(as()).send(body)).status).toBe(500);
    const ok = await request(app).put(`/api/incidents/${inc._id}`).set(as()).send(body);
    expect(ok.status).toBe(200);
    expect(ok.body.incident.status).toBe('In Progress');
    const acts = await Activity.find({ incident: inc._id });
    expect(acts).toHaveLength(1);
    expect(acts[0].action).toBe('status_changed');
  });

  it('transient transaction error is retried automatically without duplicate records', async () => {
    const transient = new MongoServerError({ message: 'transient', errorLabels: ['TransientTransactionError'] });
    expect(transient.hasErrorLabel('TransientTransactionError')).toBe(true);
    jest.spyOn(Activity, 'create').mockRejectedValueOnce(transient);
    const res = await request(app).post('/api/incidents').set(as()).send(payload);
    expect(res.status).toBe(201);
    expect(await counts()).toEqual({ incidents: 1, activities: 1, comments: 0 });
  });

  it('comment: activity failure -> 500 and no comment persisted; retry is clean', async () => {
    const inc = await mkIncident();
    failActivity();
    const url = `/api/incidents/${inc._id}/comments`;
    expect((await request(app).post(url).set(as()).send({ content: 'hello' })).status).toBe(500);
    expect(await counts()).toEqual({ incidents: 1, activities: 0, comments: 0 });
    const ok = await request(app).post(url).set(as()).send({ content: 'hello' });
    expect(ok.status).toBe(201);
    expect(ok.body.comment.author.name).toBe('Root Admin');
    expect(await counts()).toEqual({ incidents: 1, activities: 1, comments: 1 });
  });

  it('delete cascade is atomic when a step fails', async () => {
    const inc = await mkIncident();
    await request(app).post(`/api/incidents/${inc._id}/comments`).set(as()).send({ content: 'c' });
    const before = await counts();
    expect(before).toEqual({ incidents: 1, activities: 1, comments: 1 });
    // Fail the last step (the incident delete) after comments and activities were already deleted.
    jest.spyOn(Incident.prototype, 'deleteOne').mockRejectedValueOnce(new Error('delete exploded'));
    const res = await request(app).delete(`/api/incidents/${inc._id}`).set(as());
    expect(res.status).toBe(500);
    expect(await counts()).toEqual(before);
    jest.restoreAllMocks();
    expect((await request(app).delete(`/api/incidents/${inc._id}`).set(as())).status).toBe(200);
    expect(await counts()).toEqual({ incidents: 0, activities: 0, comments: 0 });
  });

  it('validation/404 errors create no activity', async () => {
    const inc = await mkIncident();
    const bad = await request(app).put(`/api/incidents/${inc._id}`).set(as()).send({ status: 'Resolved' });
    expect(bad.status).toBe(400);
    const missing = await request(app).post(`/api/incidents/${new mongoose.Types.ObjectId()}/comments`).set(as()).send({ content: 'x' });
    expect(missing.status).toBe(404);
    expect(await Activity.countDocuments()).toBe(0);
  });
});

describe('standalone mongod (fallback, no transactions)', () => {
  beforeAll(async () => { await db.connect(); await db.syncIndexes(); });
  afterAll(db.disconnect);
  beforeEach(async () => {
    await db.clear();
    admin = await createUser({ role: 'admin', name: 'Root Admin' });
  });

  it('detects no transaction support', async () => {
    expect(await supportsTransactions()).toBe(false);
  });

  it('create: activity failure -> 500, created incident is compensated away', async () => {
    failActivity();
    const res = await request(app).post('/api/incidents').set(as()).send(payload);
    expect(res.status).toBe(500);
    expect(res.body.message).toMatch(/could not be fully recorded/i);
    expect(await counts()).toEqual({ incidents: 0, activities: 0, comments: 0 });
  });

  it('create: retry after failure does not duplicate activity', async () => {
    failActivity();
    expect((await request(app).post('/api/incidents').set(as()).send(payload)).status).toBe(500);
    expect((await request(app).post('/api/incidents').set(as()).send(payload)).status).toBe(201);
    expect(await counts()).toEqual({ incidents: 1, activities: 1, comments: 0 });
  });

  it('update: activity failure -> 500 and previous field values are restored', async () => {
    const inc = await mkIncident();
    const original = await Incident.findById(inc._id).select('+priorityRank').lean();
    failActivity();
    const res = await request(app).put(`/api/incidents/${inc._id}`).set(as())
      .send({ status: 'Resolved', resolutionDetails: 'fixed', priority: 'Critical', title: 'Changed title' });
    expect(res.status).toBe(500);
    const after = await Incident.findById(inc._id).select('+priorityRank').lean();
    expect(after).toEqual(original);
    expect(await Activity.countDocuments()).toBe(0);
  });

  it('update: partial activity failure still errors and restores state', async () => {
    const inc = await mkIncident();
    const spy = jest.spyOn(Activity, 'create');
    const realCreate = Activity.create.bind(Activity);
    spy.mockImplementationOnce((...a) => { spy.mockRestore(); failActivity(); return realCreate(...a); });
    const res = await request(app).put(`/api/incidents/${inc._id}`).set(as()).send({ priority: 'High', status: 'In Progress' });
    expect(res.status).toBe(500);
    expect((await Incident.findById(inc._id)).priority).toBe('Medium');
    expect((await Incident.findById(inc._id)).status).toBe('Open');
  });

  it('comment: activity failure -> 500 and comment deleted', async () => {
    const inc = await mkIncident();
    failActivity();
    const res = await request(app).post(`/api/incidents/${inc._id}/comments`).set(as()).send({ content: 'hi' });
    expect(res.status).toBe(500);
    expect(await counts()).toEqual({ incidents: 1, activities: 0, comments: 0 });
  });

  it('successful operations still write the incident and its activity', async () => {
    const created = await request(app).post('/api/incidents').set(as()).send(payload);
    expect(created.status).toBe(201);
    const id = created.body.incident._id;
    expect((await request(app).put(`/api/incidents/${id}`).set(as()).send({ priority: 'High' })).status).toBe(200);
    expect((await request(app).post(`/api/incidents/${id}/comments`).set(as()).send({ content: 'ok' })).status).toBe(201);
    expect((await Activity.find().sort({ _id: 1 })).map((a) => a.action)).toEqual([
      'incident_created', 'priority_changed', 'comment_added',
    ]);
  });
});
