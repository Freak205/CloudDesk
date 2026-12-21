const mongoose = require('mongoose');

// Transaction support is a property of the deployment: replica sets (Atlas, dev:memory) and sharded clusters
// support multi-document transactions, a standalone mongod (plain local install) does not.
// Result is cached per MongoClient, so the `hello` round trip happens once per connection.
const cache = new WeakMap();

async function supportsTransactions() {
  const client = mongoose.connection.getClient();
  if (cache.has(client)) return cache.get(client);
  let supported;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    supported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  } catch (err) {
    // Do not cache a failed probe; treat as unsupported for this call only.
    return false;
  }
  cache.set(client, supported);
  return supported;
}

const logError = (...args) => {
  if (process.env.NODE_ENV !== 'test') console.error(...args);
};

/**
 * Run `fn(session, onRollback)` atomically when the database supports transactions.
 *
 *  - Transactional (replica set / sharded): fn runs inside session.withTransaction. The driver may RE-RUN fn
 *    after a transient error, so fn must re-read all state it depends on inside the callback and must not
 *    keep results of a previous attempt. Any thrown error aborts the whole transaction (nothing persists).
 *    onRollback is a no-op here (the database does the rollback).
 *  - Fallback (standalone): fn runs once with session === null. Writes are NOT atomic. Callers register
 *    best-effort compensating actions through onRollback(asyncFn); if fn throws they are run in reverse order
 *    and the original error is rethrown. A compensation can itself fail (or the process can die), so this is
 *    weaker than a real transaction.
 */
async function runInTransaction(fn) {
  if (await supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await fn(session, () => {});
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  const compensations = [];
  try {
    return await fn(null, (undo) => compensations.push(undo));
  } catch (err) {
    for (const undo of compensations.reverse()) {
      try {
        await undo();
      } catch (undoErr) {
        logError('[transaction] compensation failed:', undoErr);
      }
    }
    throw err;
  }
}

module.exports = { runInTransaction, supportsTransactions };
