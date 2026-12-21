jest.setTimeout(60000);
const db = require('./helpers/db');
const User = require('../src/models/User');
const path = require('path');
const { spawnSync } = require('child_process');
const { seedAdmin, missingAdminVars } = require('../src/services/adminSeedService');

const input = (o = {}) => ({ name: 'Root Admin', email: 'root@example.com', password: 'supersecret1', ...o });

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(() => db.clear());
afterAll(() => db.disconnect());

describe('seedAdmin', () => {
  test('creates admin with hashed password', async () => {
    expect((await seedAdmin(input())).status).toBe('created');
    const u = await User.findOne({ email: 'root@example.com' }).select('+password');
    expect(u.role).toBe('admin');
    expect(u.password).not.toBe('supersecret1');
    expect(u.password).toMatch(/^\$2[aby]\$/);
    expect(await u.comparePassword('supersecret1')).toBe(true);
  });

  test('is idempotent', async () => {
    await seedAdmin(input());
    expect((await seedAdmin(input())).status).toBe('exists');
    expect(await User.countDocuments()).toBe(1);
  });

  test('does not overwrite existing password', async () => {
    await seedAdmin(input());
    await seedAdmin(input({ password: 'differentpass9' }));
    const u = await User.findOne({ email: 'root@example.com' }).select('+password');
    expect(await u.comparePassword('supersecret1')).toBe(true);
    expect(await u.comparePassword('differentpass9')).toBe(false);
  });

  test('does not promote existing engineer', async () => {
    await User.create({ name: 'Eng One', email: 'root@example.com', password: 'engpassword1' });
    expect((await seedAdmin(input())).status).toBe('exists-not-admin');
    const u = await User.findOne({ email: 'root@example.com' }).select('+password');
    expect(u.role).toBe('engineer');
    expect(await u.comparePassword('engpassword1')).toBe(true);
  });

  test('rejects missing and short fields', async () => {
    await expect(seedAdmin(input({ password: undefined }))).rejects.toThrow(/password is required/i);
    await expect(seedAdmin(input({ password: 'short' }))).rejects.toThrow(/at least 8/);
    await expect(seedAdmin(input({ email: '' }))).rejects.toThrow(/email is required/i);
    await expect(seedAdmin(input({ name: '' }))).rejects.toThrow(/name is required/i);
    expect(await User.countDocuments()).toBe(0);
  });
});

describe('seed script env handling', () => {
  test('missingAdminVars reports names only', () => {
    expect(missingAdminVars({})).toEqual(['ADMIN_EMAIL', 'ADMIN_PASSWORD']);
    expect(missingAdminVars({ email: 'a@b.co', password: 'x' })).toEqual([]);
    expect(missingAdminVars({ email: '  ', password: 'pw' })).toEqual(['ADMIN_EMAIL']);
  });

  test('script exits 1 with a clear message when ADMIN_* are missing (no DB needed)', () => {
    const res = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/seedAdmin.js')], {
      env: { ...process.env, ADMIN_EMAIL: '', ADMIN_PASSWORD: '', MONGODB_URI: 'mongodb://u:topsecretpw@127.0.0.1:1/x' },
      encoding: 'utf8',
      timeout: 30000,
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/ADMIN_EMAIL, ADMIN_PASSWORD/);
    expect(res.stdout + res.stderr).not.toContain('topsecretpw');
  });
});
