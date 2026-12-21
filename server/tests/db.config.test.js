jest.setTimeout(60000);
const mongoose = require('mongoose');
const db = require('./helpers/db');
const { connectDB, connectWithRetry, disconnectDB, redact } = require('../src/config/db');

describe('db config', () => {
  test('connectDB without URI rejects clearly', async () => {
    await expect(connectDB('')).rejects.toThrow(/MONGODB_URI is not set/);
  });

  test('unreachable URI rejects without leaking credentials', async () => {
    const uri = 'mongodb://fakeuser:secretpass@127.0.0.1:1/test';
    let err;
    try {
      await connectDB(uri, { serverSelectionTimeoutMS: 500 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect(err.message).toMatch(/connection failed/i);
    expect(err.message).not.toContain('secretpass');
    expect(err.message).not.toContain('fakeuser');
    expect(err.message).not.toContain(uri);
  });

  test('redact removes credentials and URIs', () => {
    const uri = 'mongodb+srv://u:secretpass@cluster.example.net/db';
    const out = redact(`failed for ${uri} with secretpass`, uri);
    expect(out).not.toContain('secretpass');
    expect(out).not.toContain('cluster.example.net');
  });

  test('redact handles srv URIs with encoded passwords and multi-host URIs', () => {
    const srv = 'mongodb+srv://atlasUser:p%40ss%2Fword@cluster0.abcde.mongodb.net/clouddesk?retryWrites=true&w=majority';
    const out = redact(`querySrv ENOTFOUND for atlasUser p@ss/word and ${srv}`, srv);
    for (const leak of ['p%40ss', 'p@ss/word', 'atlasUser', 'cluster0.abcde']) expect(out).not.toContain(leak);

    const multi = 'mongodb://dbuser:hunter2pw@h1.example.net:27017,h2.example.net:27017/db?replicaSet=rs0';
    const out2 = redact('auth failed for dbuser with hunter2pw', multi);
    expect(out2).not.toContain('hunter2pw');
    expect(out2).not.toContain('dbuser');
  });

  test('connectDB with a srv URI never leaks credentials or host in the error', async () => {
    const uri = 'mongodb+srv://fakeuser:fakepass123@nonexistent-cluster.invalid/clouddesk';
    let err;
    try {
      await connectDB(uri, { serverSelectionTimeoutMS: 800 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    for (const leak of ['fakepass123', 'fakeuser', uri]) expect(err.message).not.toContain(leak);
  });

  test('connectWithRetry retries a capped number of times then rejects redacted', async () => {
    const uri = 'mongodb://fakeuser:secretpass@127.0.0.1:1/test';
    const onRetry = jest.fn();
    await expect(
      connectWithRetry(uri, { attempts: 2, delayMs: 10, options: { serverSelectionTimeoutMS: 300 }, onRetry })
    ).rejects.toThrow(/connection failed/i);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('connectWithRetry does not retry a missing URI', async () => {
    const onRetry = jest.fn();
    await expect(connectWithRetry('', { attempts: 3, delayMs: 10, onRetry })).rejects.toThrow(/not set/);
    expect(onRetry).not.toHaveBeenCalled();
  });

  test('connect and disconnect work against in-memory server', async () => {
    await db.connect();
    expect(mongoose.connection.readyState).toBe(1);
    await disconnectDB();
    expect(mongoose.connection.readyState).toBe(0);
    await db.disconnect();
  });
});
