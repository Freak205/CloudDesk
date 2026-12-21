jest.setTimeout(60000);
const db = require('./helpers/db');
const Counter = require('../src/models/Counter');

beforeAll(async () => {
  await db.connect();
  await db.syncIndexes();
});
afterEach(() => db.clear());
afterAll(() => db.disconnect());

describe('Counter model', () => {
  test('next() increments', async () => {
    expect(await Counter.next('incident')).toBe(1);
    expect(await Counter.next('incident')).toBe(2);
    expect(await Counter.next('incident')).toBe(3);
  });

  test('separate names are independent', async () => {
    await Counter.next('a');
    await Counter.next('a');
    expect(await Counter.next('b')).toBe(1);
    expect(await Counter.next('a')).toBe(3);
  });

  test('30 concurrent next() calls are unique 1..30', async () => {
    const vals = await Promise.all(Array.from({ length: 30 }, () => Counter.next('race')));
    expect(new Set(vals).size).toBe(30);
    expect([...vals].sort((x, y) => x - y)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });
});
