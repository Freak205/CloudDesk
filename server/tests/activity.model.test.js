jest.setTimeout(60000);
const db = require('./helpers/db');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Activity = require('../src/models/Activity');

let user;
let incident;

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
  incident = await Incident.create({
    title: 'Server down',
    description: 'The primary server is not responding.',
    category: 'Infrastructure',
    reportedBy: user._id,
  });
});

describe('Activity model', () => {
  it('requires incident, performedBy, action and description', async () => {
    const err = await new Activity({}).validate().catch((e) => e);
    ['incident', 'performedBy', 'action', 'description'].forEach((f) => expect(err.errors[f]).toBeDefined());
  });

  it('rejects invalid action', async () => {
    await expect(
      Activity.create({ incident: incident._id, performedBy: user._id, action: 'exploded', description: 'x' })
    ).rejects.toThrow(/not a valid enum/);
  });

  it('stores previous and new values and has no updatedAt', async () => {
    const a = await Activity.create({
      incident: incident._id,
      performedBy: user._id,
      action: 'status_changed',
      description: 'Status changed',
      previousValue: 'Open',
      newValue: 'In Progress',
    });
    const found = await Activity.findById(a._id).lean();
    expect(found.previousValue).toBe('Open');
    expect(found.newValue).toBe('In Progress');
    expect(found.createdAt).toBeInstanceOf(Date);
    expect(found.updatedAt).toBeUndefined();
  });

  it('defaults values to null and limits description', async () => {
    const base = { incident: incident._id, performedBy: user._id, action: 'incident_created' };
    const a = await Activity.create({ ...base, description: 'Created' });
    expect(a.previousValue).toBeNull();
    expect(a.newValue).toBeNull();
    await expect(Activity.create({ ...base, description: 'a'.repeat(501) })).rejects.toThrow(/at most 500/);
  });
});
