const { ZodError } = require('zod');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { NODE_ENV } = require('../config/env');

function notFound(req, res, next) {
  const err = new Error(`Not Found - ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

// Translate known library errors into safe, consistent client responses.
function normalize(err) {
  if (err instanceof ZodError) {
    return {
      statusCode: 400,
      message: 'Validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    };
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return {
      statusCode: 400,
      message: 'Validation failed',
      details: Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    };
  }
  if (err instanceof mongoose.Error.CastError) {
    return { statusCode: 400, message: `Invalid ${err.path}` };
  }
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return { statusCode: 409, message: `A record with this ${field} already exists` };
  }
  if (err instanceof jwt.TokenExpiredError) {
    return { statusCode: 401, message: 'Session expired. Please log in again.' };
  }
  if (err instanceof jwt.JsonWebTokenError) {
    return { statusCode: 401, message: 'Invalid authentication token' };
  }
  if (err && err.type === 'entity.parse.failed') {
    return { statusCode: 400, message: 'Malformed JSON body' };
  }
  if (err && (err.name === 'MongooseServerSelectionError' || err.name === 'MongoNetworkError')) {
    return { statusCode: 503, message: 'Database is unavailable. Please try again shortly.' };
  }
  if (err && err.name === 'MongooseError' && /buffering timed out/i.test(err.message)) {
    return { statusCode: 503, message: 'Database is unavailable. Please try again shortly.' };
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const known = normalize(err);
  const statusCode = known?.statusCode || err.statusCode || err.status || 500;
  const body = { success: false, message: known?.message || err.message || 'Internal Server Error' };
  const details = known?.details || err.details;
  if (details) body.details = details;

  if (statusCode >= 500) {
    if (NODE_ENV !== 'test') console.error('[error]', err);
    // AppError messages are written for clients (operational); only unexpected errors are masked.
    if (NODE_ENV === 'production' && !known && err.name !== 'AppError') body.message = 'Internal Server Error';
  }
  if (NODE_ENV === 'development') body.stack = err.stack;
  res.status(statusCode).json(body);
}

module.exports = { notFound, errorHandler };
