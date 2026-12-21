const mongoose = require('mongoose');

const isDbConnected = () => mongoose.connection.readyState === 1;

// Fail fast with 503 instead of letting Mongoose buffer commands for 10s while the DB is down.
function requireDb(_req, res, next) {
  if (isDbConnected()) return next();
  res.status(503).json({ success: false, message: 'Database is unavailable. Please try again shortly.' });
}

function healthHandler(_req, res) {
  if (isDbConnected()) return res.json({ status: 'ok', database: 'connected' });
  res.status(503).json({ status: 'degraded', database: 'disconnected' });
}

module.exports = { requireDb, healthHandler, isDbConnected };
