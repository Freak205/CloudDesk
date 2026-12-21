jest.setTimeout(60000);
const mongoose = require('mongoose');
const db = require('./helpers/db');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');

let user;
let other;
const valid = (o = {}) => ({
  title: 'Server down',
  description: 'The primary server is not responding.',
  category: 'Infrastructure',
  reportedBy: user._id,
  ...o,
});

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(async () => {
  await db.clear();
});
afterAll(async () => {
  await db.disconnect();
});
beforeEach(async () => {
  user = await User.create({ name: 'Alice', email: 'alice@example.com', password: 'password123' });
  other = await User.create({ name: 'Bob', email: 'bob@example.com', password: 'password123' });
});

describe('Incident model', () => {
  it('rejects missing required fields', async () => {
    const err = await new Incident({}).validate().catch((e) => e);
    expect(err.errors.title).toBeDefined();
    expect(err.errors.description).toBeDefined();
    expect(err.errors.category).toBeDefined();
    expect(err.errors.reportedBy).toBeDefined();
  });

  it.each([['priority', 'Urgent'], ['status', 'Done'], ['category', 'Nope']])(
    'rejects invalid enum for %s',
    async (field, value) => {
      await expect(Incident.create(valid({ [field]: value }))).rejects.toThrow(/not a valid enum/);
    }
  );

  it('applies defaults', async () => {
    const i = await Incident.create(valid());
    expect(i.priority).toBe('Medium');
    expect(i.status).toBe('Open');
    expect(i.assignedTo).toBeNull();
    expect(i.resolutionDetails).toBe('');
    expect(i.resolvedAt).toBeNull();
    expect(i.createdAt).toBeInstanceOf(Date);
    expect(i.toJSON().__v).toBeUndefined();
  });

  it('enforces title and description length limits', async () => {
    await expect(Incident.create(valid({ title: 'ab' }))).rejects.toThrow(/at least 3/);
    await expect(Incident.create(valid({ title: 'a'.repeat(151) }))).rejects.toThrow(/at most 150/);
    await expect(Incident.create(valid({ description: 'short' }))).rejects.toThrow(/at least 10/);
    await expect(Incident.create(valid({ description: 'a'.repeat(5001) }))).rejects.toThrow(/at most 5000/);
  });

  it('rejects Resolved/Closed without resolutionDetails', async () => {
    await expect(Incident.create(valid({ status: 'Resolved' }))).rejects.toThrow(/Resolution details are required/);
    await expect(
      Incident.create(valid({ status: 'Closed', resolutionDetails: '   ' }))
    ).rejects.toThrow(/Resolution details are required/);
  });

  it('sets resolvedAt on resolve and clears it on reopen', async () => {
    const i = await Incident.create(valid());
    i.status = 'Resolved';
    i.resolutionDetails = 'Restarted the server';
    await i.save();
    expect(i.resolvedAt).toBeInstanceOf(Date);
    i.status = 'Open';
    await i.save();
    expect(i.resolvedAt).toBeNull();
  });

  it('populates reportedBy and assignedTo', async () => {
    const i = await Incident.create(valid({ assignedTo: other._id }));
    const found = await Incident.findById(i._id).populate('reportedBy assignedTo');
    expect(found.reportedBy.name).toBe('Alice');
    expect(found.assignedTo.name).toBe('Bob');
  });

  it('generates INC-0001 and sequential ids', async () => {
    const a = await Incident.create(valid());
    const b = await Incident.create(valid());
    expect(a.incidentId).toBe('INC-0001');
    expect(b.incidentId).toBe('INC-0002');
  });

  it('generates unique ids for concurrent creates', async () => {
    const docs = await Promise.all(Array.from({ length: 30 }, () => Incident.create(valid())));
    expect(new Set(docs.map((d) => d.incidentId)).size).toBe(30);
  });

  it('keeps incidentId immutable on update-save', async () => {
    const i = await Incident.create(valid());
    i.incidentId = 'INC-9999';
    i.title = 'Changed title';
    await i.save();
    const found = await Incident.findById(i._id);
    expect(found.incidentId).toBe('INC-0001');
    expect(found.title).toBe('Changed title');
  });

  it('enforces unique incidentId index on direct insert', async () => {
    await Incident.create(valid());
    await expect(
      Incident.collection.insertOne({ ...valid(), incidentId: 'INC-0001' })
    ).rejects.toThrow(/duplicate key/);
  });

  it('has expected indexes', async () => {
    const idx = await Incident.collection.indexes();
    const names = idx.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['status_1_priority_1', 'assignedTo_1_status_1', 'category_1']));
    expect(idx.some((i) => i.weights)).toBe(true);
    expect(mongoose.models.Incident).toBe(Incident);
  });
});
