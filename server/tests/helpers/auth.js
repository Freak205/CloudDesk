const User = require('../../src/models/User');
const { COOKIE_NAME, signToken } = require('../../src/services/tokenService');

let counter = 0;

async function createUser(overrides = {}) {
  counter += 1;
  return User.create({
    name: `Test User ${counter}`,
    email: `user${counter}-${Date.now()}@example.com`,
    password: 'Password123!',
    role: 'engineer',
    ...overrides,
  });
}

// Cookie header value for supertest: .set('Cookie', authCookie(user))
function authCookie(user, options) {
  return `${COOKIE_NAME}=${signToken(user._id, { tv: user.tokenVersion || 0, ...options })}`;
}

module.exports = { createUser, authCookie };
