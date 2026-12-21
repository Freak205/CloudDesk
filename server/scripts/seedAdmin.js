const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = require('../src/config/env');
const { connectDB, disconnectDB, redact } = require('../src/config/db');
const { seedAdmin, missingAdminVars } = require('../src/services/adminSeedService');

async function main() {
  const missing = missingAdminVars({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  if (missing.length) {
    console.error(`[seed] Missing required environment variable(s): ${missing.join(', ')}. Set them in server/.env (see .env.example).`);
    return 1;
  }
  await connectDB();
  try {
    const result = await seedAdmin({ name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    const msgs = {
      created: `Admin created: ${result.email}`,
      exists: `Admin already exists: ${result.email} (unchanged)`,
      'exists-not-admin': `User ${result.email} exists but is not an admin; not modified`,
    };
    console.log(`[seed] ${msgs[result.status]}`);
    return result.status === 'exists-not-admin' ? 1 : 0;
  } finally {
    await disconnectDB();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`[seed] failed: ${redact(err.message, process.env.MONGODB_URI)}`);
    process.exit(1);
  });
