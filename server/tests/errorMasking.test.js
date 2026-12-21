const express = require('express');
const request = require('supertest');

// errorMiddleware reads NODE_ENV when it is first loaded, so load it in isolation as 'production'.
function buildApp(nodeEnv, makeError) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = nodeEnv;
  let app;
  jest.isolateModules(() => {
    const { errorHandler } = require('../src/middleware/errorMiddleware');
    app = express();
    app.get('/boom', (_req, _res, next) => next(makeError()));
    app.use(errorHandler);
  });
  process.env.NODE_ENV = previous;
  return app;
}

describe('production error masking', () => {
  const quiet = () => jest.spyOn(console, 'error').mockImplementation(() => {});
  afterEach(() => jest.restoreAllMocks());

  it('masks unexpected 5xx errors and never includes a stack', async () => {
    quiet();
    const app = buildApp('production', () => new Error('secret internal detail: db host x'));
    const res = await request(app).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Internal Server Error');
    expect(JSON.stringify(res.body)).not.toMatch(/secret|stack/i);
  });

  it('keeps deliberate AppError messages (e.g. the audit-record failure) visible', async () => {
    quiet();
    const AppError = require('../src/utils/AppError');
    const msg = 'The change could not be fully recorded. Please verify and retry.';
    const app = buildApp('production', () => new AppError(msg, 500));
    const res = await request(app).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.message).toBe(msg);
    expect(res.body.stack).toBeUndefined();
  });
});
