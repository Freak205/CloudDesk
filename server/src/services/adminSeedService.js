const User = require('../models/User');
const { ROLES } = require('../utils/constants');

// Names of required ADMIN_* env vars that are unset/blank (never returns values).
function missingAdminVars({ email, password } = {}) {
  const missing = [];
  if (!email || !String(email).trim()) missing.push('ADMIN_EMAIL');
  if (!password) missing.push('ADMIN_PASSWORD');
  return missing;
}

async function seedAdmin({ name, email, password } = {}) {
  if (!name || !String(name).trim()) throw new Error('Admin name is required');
  if (!email || !String(email).trim()) throw new Error('Admin email is required');
  if (!password) throw new Error('Admin password is required');
  if (String(password).length < 8) throw new Error('Admin password must be at least 8 characters');

  const normalized = String(email).trim().toLowerCase();
  const existing = await User.findOne({ email: normalized });
  if (existing) {
    return { status: existing.role === ROLES.ADMIN ? 'exists' : 'exists-not-admin', email: normalized };
  }
  await User.create({ name, email: normalized, password, role: ROLES.ADMIN });
  return { status: 'created', email: normalized };
}

module.exports = { seedAdmin, missingAdminVars };
