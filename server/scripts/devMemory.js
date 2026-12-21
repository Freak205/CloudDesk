// Local development helper: runs the REAL API against a throwaway in-memory MongoDB.
// Use until a MongoDB Atlas URI is configured. Data is lost when the process stops.
// Usage: npm run dev:memory   (admin login: DEV_ADMIN_EMAIL / DEV_ADMIN_PASSWORD, printed on start)
const crypto = require('crypto');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

async function main() {
  // Single-node replica set so transactions work exactly like Atlas.
  const mongod = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: { version: process.env.MONGOMS_VERSION || '7.0.14' },
  });
  process.env.MONGODB_URI = mongod.getUri('clouddesk');
  process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
  const email = process.env.DEV_ADMIN_EMAIL || 'admin@clouddesk.local';
  const password = process.env.DEV_ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');

  // env.js loads dotenv without overriding variables already set above.
  const { connectDB } = require('../src/config/db');
  const { seedAdmin } = require('../src/services/adminSeedService');
  await connectDB();
  const result = await seedAdmin({ name: 'CloudDesk Admin', email, password });
  console.log(`[dev:memory] in-memory MongoDB (single-node replica set) ready. Admin ${result.status}: ${email}`);
  if (result.status === 'created') console.log(`[dev:memory] admin password (this run only): ${password}`);

  // Reuse this single connection: start the same Express app that server.js starts.
  const { PORT } = require('../src/config/env');
  const server = require('../src/app').listen(PORT, () => {
    console.log(`[dev:memory] CloudDesk API listening on port ${PORT}`);
  });

  const stop = async () => { server.close(); await mongod.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => { console.error('[dev:memory] failed:', err.message); process.exit(1); });
