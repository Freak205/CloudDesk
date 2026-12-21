const mongoose = require('mongoose');
const { MongoMemoryServer, MongoMemoryReplSet } = require('mongodb-memory-server');

let mongod;
let replSet;

// In-memory MongoDB: no Atlas credentials needed for automated tests.
async function connect() {
  // Pinned: the library's default (8.3.16, a development release) rejects the Node driver
  // handshake on this setup. 7.0.x is a stable release the driver supports.
  const version = process.env.MONGOMS_VERSION || '7.0.14';
  mongod = await MongoMemoryServer.create({ binary: { version } });
  await mongoose.connect(mongod.getUri());
}

// Single-node replica set: supports multi-document transactions (like Atlas).
async function connectReplSet() {
  const version = process.env.MONGOMS_VERSION || '7.0.14';
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version } });
  await mongoose.connect(replSet.getUri());
}

async function syncIndexes() {
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

async function clear() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

async function disconnect() {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  if (replSet) await replSet.stop();
  mongod = undefined;
  replSet = undefined;
}

module.exports = { connect, connectReplSet, syncIndexes, clear, disconnect };
