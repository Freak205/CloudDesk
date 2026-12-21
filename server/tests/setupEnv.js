// Test-only environment. Runs before each test file; real secrets are never used in tests.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-jwt-secret-not-for-production-use';
process.env.JWT_EXPIRES_IN = '1h';
