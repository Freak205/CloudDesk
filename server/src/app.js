const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const { makeLimiter } = require('./middleware/rateLimiters');
const { CLIENT_URL, NODE_ENV, TRUST_PROXY } = require('./config/env');
const { requireDb, healthHandler } = require('./middleware/dbMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

const app = express();

// Behind a hosting proxy (Render, Railway, ...) set TRUST_PROXY so rate limiting sees real client IPs.
if (TRUST_PROXY !== false) app.set('trust proxy', TRUST_PROXY);

app.use(helmet());
app.use(cors({ origin: CLIENT_URL.replace(/\/+$/, ''), credentials: true }));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());
if (NODE_ENV !== 'test') app.use(morgan(NODE_ENV === 'production' ? 'combined' : 'dev'));

// General per-IP ceiling. Generous because the SPA makes several API calls per page; credential
// endpoints have their own much stricter limiters. Always answers JSON, and is skipped in tests.
app.use(
  makeLimiter({
    limit: parseInt(process.env.RATE_LIMIT_MAX, 10) || 1000,
    message: 'Too many requests. Please wait a moment and try again.',
  })
);

app.get('/api/health', healthHandler);

// Every real API route answers 503 immediately while MongoDB is down (unknown paths still 404).
app.use(['/api/auth', '/api/incidents', '/api/users', '/api/dashboard'], requireDb);

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/incidents', require('./routes/incidentRoutes'));
app.use('/api/incidents', require('./routes/commentRoutes')); // /:id/comments, /:id/activity
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;