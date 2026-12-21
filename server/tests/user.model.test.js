jest.setTimeout(60000);
const mongoose = require('mongoose');
const db = require('./helpers/db');
const User = require('../src/models/User');

const valid = (o = {}) => ({ name: 'Ada Lovelace', email: 'ada@example.com', password: 'password123', ...o });

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(() => db.clear());
afterAll(() => db.disconnect());

describe('User model', () => {
  test.each(['name', 'email', 'password'])('requires %s', async (field) => {
    await expect(User.create(valid({ [field]: undefined }))).rejects.toThrow(/required/i);
  });

  test('rejects invalid email', async () => {
    await expect(User.create(valid({ email: 'not-an-email' }))).rejects.toThrow(/invalid/i);
  });

  test('rejects short password', async () => {
    await expect(User.create(valid({ password: 'short' }))).rejects.toThrow(/at least 8/);
  });

  test('rejects duplicate email including different case', async () => {
    await User.create(valid());
    await expect(User.create(valid({ email: 'ADA@Example.com' }))).rejects.toThrow(/duplicate|E11000/i);
  });

  test('lowercases and trims email', async () => {
    const u = await User.create(valid({ email: '  Ada@Example.COM ' }));
    expect(u.email).toBe('ada@example.com');
  });

  test('defaults role engineer and isActive true', async () => {
    const u = await User.create(valid());
    expect(u.role).toBe('engineer');
    expect(u.isActive).toBe(true);
  });

  test('rejects invalid role', async () => {
    await expect(User.create(valid({ role: 'superuser' }))).rejects.toThrow(/role/i);
  });

  test('stores password hashed and comparePassword works', async () => {
    await User.create(valid());
    const u = await User.findOne({ email: 'ada@example.com' }).select('+password');
    expect(u.password).not.toBe('password123');
    expect(u.password).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(await u.comparePassword('password123')).toBe(true);
    expect(await u.comparePassword('wrong-password')).toBe(false);
  });

  test('does not re-hash on unrelated save', async () => {
    await User.create(valid());
    const u = await User.findOne({ email: 'ada@example.com' }).select('+password');
    const before = u.password;
    u.name = 'Ada Byron';
    await u.save();
    const after = await User.findOne({ email: 'ada@example.com' }).select('+password');
    expect(after.password).toBe(before);
    expect(after.name).toBe('Ada Byron');
  });

  test('toJSON, toObject, JSON.stringify omit password', async () => {
    const u = await User.create(valid());
    expect(u.toJSON()).not.toHaveProperty('password');
    expect(u.toObject()).not.toHaveProperty('password');
    expect(JSON.stringify(u)).not.toMatch(/password/i);
    const withPw = await User.findById(u._id).select('+password');
    expect(withPw.password).toBeDefined();
    expect(withPw.toJSON()).not.toHaveProperty('password');
    expect(JSON.stringify(withPw)).not.toContain(withPw.password);
  });

  test('find without select(+password) returns no password', async () => {
    await User.create(valid());
    const u = await User.findOne({ email: 'ada@example.com' });
    expect(u.password).toBeUndefined();
    const lean = await User.findOne({ email: 'ada@example.com' }).lean();
    expect(lean).not.toHaveProperty('password');
    expect(mongoose.connection.readyState).toBe(1);
  });
});
