const mongoose = require('mongoose');
const { MONGODB_URI } = require('./env');

let listenersAttached = false;

// Defaults suitable for MongoDB Atlas (mongodb+srv:// URIs, retryWrites/w=majority come from the URI
// or driver defaults). Fail fast on an unreachable cluster instead of hanging.
const DEFAULT_OPTIONS = {
  serverSelectionTimeoutMS: 10000,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 45000,
  maxPoolSize: 10,
};

// Strip anything that looks like a connection string or credentials from a message.
function redact(message, uri) {
  let out = String(message || '').replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb://<redacted>');
  if (uri) {
    const secrets = new Set();
    try {
      const u = new URL(uri);
      [u.username, u.password].forEach((s) => {
        if (s) {
          secrets.add(s);
          try {
            secrets.add(decodeURIComponent(s));
          } catch (_) {
            /* keep raw form only */
          }
        }
      });
    } catch (_) {
      /* unparsable (e.g. multi-host) URI: fall back to a credentials regex */
    }
    const m = /^[a-z+]+:\/\/([^:/@\s]+):([^@\s]+)@/i.exec(String(uri));
    if (m) {
      secrets.add(m[1]);
      secrets.add(m[2]);
      try {
        secrets.add(decodeURIComponent(m[2]));
      } catch (_) {
        /* ignore */
      }
    }
    for (const s of secrets) if (s) out = out.split(s).join('<redacted>');
  }
  return out;
}

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('error', (err) => console.error(`[db] connection error: ${redact(err && err.message)}`));
  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
  mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));
}

async function connectDB(uri = MONGODB_URI, options = {}) {
  if (!uri) {
    throw new Error('MONGODB_URI is not set');
  }
  attachListeners();
  try {
    return await mongoose.connect(uri, { ...DEFAULT_OPTIONS, ...options });
  } catch (err) {
    throw new Error(`MongoDB connection failed: ${redact(err.message, uri)}`);
  }
}

// A few capped attempts for the initial connection (e.g. Atlas cold start / transient DNS).
// A missing URI is a config error and is not retried. Rejects with the last (redacted) error.
async function connectWithRetry(uri = MONGODB_URI, { attempts = 3, delayMs = 2000, options = {}, onRetry } = {}) {
  let lastErr;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return await connectDB(uri, options);
    } catch (err) {
      lastErr = err;
      if (!uri || i === attempts) break;
      if (onRetry) onRetry(i, err);
      await new Promise((r) => setTimeout(r, delayMs * i));
    }
  }
  throw lastErr;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, connectWithRetry, disconnectDB, redact, DEFAULT_OPTIONS };
