const env = require('./config/env');
const { connectWithRetry, disconnectDB, redact } = require('./config/db');

try {
  env.assertProductionConfig();
} catch (err) {
  console.error(`[server] ${err.message}`);
  process.exit(1);
}

const app = require('./app');
const { PORT, MONGODB_URI, NODE_ENV } = env;

// Never claim "connected" unless connectDB actually resolved. Until then (or if it fails outside
// production) API routes answer 503 via the requireDb middleware; production exits non-zero.
if (!MONGODB_URI) {
  console.warn('[server] WARNING: MONGODB_URI is not set. Starting without a database; API routes return 503.');
} else {
  connectWithRetry(MONGODB_URI, {
    onRetry: (n, err) => console.warn(`[db] attempt ${n} failed, retrying: ${redact(err.message, MONGODB_URI)}`),
  })
    .then(() => console.log('[db] MongoDB connected'))
    .catch((err) => {
      console.error(`[db] ${redact(err.message, MONGODB_URI)}`);
      if (NODE_ENV === 'production') process.exit(1);
      console.error('[db] continuing without a database; API routes return 503');
    });
}

const server = app.listen(PORT, () => {
  console.log(`[server] CloudDesk API listening on port ${PORT}`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} received, shutting down`);
  server.close(async () => {
    try {
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      console.error(`[server] shutdown error: ${redact(err.message, MONGODB_URI)}`);
      process.exit(1);
    }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
