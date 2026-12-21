jest.setTimeout(60000);
const db = require('./helpers/db');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Comment = require('../src/models/Comment');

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

describe('Comment model', () => {
  it('requires incident, author and content', async () => {
    const err = await new Comment({}).validate().catch((e) => e);
    expect(err.errors.incident).toBeDefined();
    expect(err.errors.author).toBeDefined();
    expect(err.errors.content).toBeDefined();
  });

  it('rejects empty and too-long content', async () => {
    const base = { incident: incident._id, author: user._id };
    await expect(Comment.create({ ...base, content: '   ' })).rejects.toThrow(/Content/);
    await expect(Comment.create({ ...base, content: 'a'.repeat(2001) })).rejects.toThrow(/at most 2000/);
    const ok = await Comment.create({ ...base, content: 'a'.repeat(2000) });
    expect(ok._id).toBeDefined();
  });

  it('populates author', async () => {
    await Comment.create({ incident: incident._id, author: user._id, content: 'Looking into it' });
    const c = await Comment.findOne().populate('author');
    expect(c.author.name).toBe('Alice');
  });

  it('orders by createdAt ascending', async () => {
    const base = { incident: incident._id, author: user._id };
    await Comment.create({ ...base, content: 'first' });
    await new Promise((r) => setTimeout(r, 5));
    await Comment.create({ ...base, content: 'second' });
    const list = await Comment.find({ incident: incident._id }).sort({ createdAt: 1 });
    expect(list.map((c) => c.content)).toEqual(['first', 'second']);
  });
});
