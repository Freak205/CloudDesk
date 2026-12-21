// Shared context handed to every journey: URLs, credentials, API helpers and a browser launcher.
const { createApi } = require('./api');
const cdp = require('./cdp');

const USER_PASSWORD = 'Passw0rd!x';

function createContext({ base, adminEmail, adminPassword }) {
  const ctx = {
    base, adminEmail, adminPassword, userPassword: USER_PASSWORD,
    // Browser through the Vite dev server (same-origin cookies, API proxied to :5000).
    launch: (opts = {}) => cdp.launch({ base, ...opts }),
    newApi: () => createApi(base),
    async adminApi() { const a = createApi(base); await a.login(adminEmail, adminPassword); return a; },
    // Register an engineer through the API (idempotent: a 409 means it already exists) and return its user record.
    async ensureUser(name, email) {
      const api = createApi(base);
      await api.post('/auth/register', { name, email, password: USER_PASSWORD });
      const admin = await ctx.adminApi();
      const list = await admin.get(`/users?search=${encodeURIComponent(email)}&limit=20`);
      return list.json.users.find((u) => u.email === email);
    },
    async createIncident(api, data) {
      const r = await api.post('/incidents', { priority: 'Medium', category: 'Application', ...data });
      if (r.status !== 201) throw new Error(`createIncident failed (${r.status}): ${JSON.stringify(r.json)}`);
      return r.json.incident;
    },
  };
  return ctx;
}
module.exports = { createContext, USER_PASSWORD };
