#!/usr/bin/env node
// CloudDesk end-to-end runner. Starts the REAL stack (in-memory MongoDB + Express API + Vite client),
// drives headless Chrome through user journeys, prints a PASS/FAIL summary, and always tears everything down.
//   node e2e/run.js [--screenshots] [--only=<journey-name>]
const { spawn, execSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Checklist } = require('./lib/check');
const { createContext } = require('./lib/context');
const cdp = require('./lib/cdp');

const ROOT = path.resolve(__dirname, '..');
const API_PORT = 5000;
const CLIENT_PORT = 5173;
const BASE = `http://localhost:${CLIENT_PORT}`;
const ADMIN_EMAIL = 'admin@clouddesk.local';
const ADMIN_PASSWORD = `Adm-${crypto.randomBytes(9).toString('hex')}!A1`;

const args = process.argv.slice(2);
const withScreenshots = args.includes('--screenshots');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7) || null;

const JOURNEYS = ['auth-engineer', 'admin', 'engineer-resolve', 'list-users', 'settings-dashboard', 'mobile'].map((n) => require(`./journeys/${n}`));
const procs = [];
const logs = {};
let tornDown = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function start(name, command, cmdArgs, env, opts = {}) {
  const logFile = path.join(os.tmpdir(), `clouddesk-e2e-${name}.log`);
  const out = fs.openSync(logFile, 'w');
  logs[name] = logFile;
  const p = spawn(command, cmdArgs, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', out, out], windowsHide: true, ...opts });
  procs.push({ name, p });
  return p;
}

function portOwners(port) {
  try {
    const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' });
    return [...new Set(out.split('\n').filter((l) => l.includes(`:${port} `) && /LISTENING/i.test(l)).map((l) => l.trim().split(/\s+/).pop()))];
  } catch { return []; }
}

async function waitFor(label, fn, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { if (await fn()) return; } catch { /* not ready */ }
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function teardown() {
  if (tornDown) return;
  tornDown = true;
  cdp.closeAll();
  for (const { p } of procs) if (p.pid) cdp.killTree(p.pid);
  // Wait for the ports to be released (child processes can linger for a moment).
  for (let i = 0; i < 20 && [API_PORT, CLIENT_PORT].some((x) => portOwners(x).length); i++) await sleep(500);
  const leftovers = [API_PORT, CLIENT_PORT].flatMap((x) => portOwners(x).map((pid) => ({ port: x, pid })));
  for (const { pid } of leftovers) cdp.killTree(pid); // only reached for processes we started (ports were free before)
  if (leftovers.length) await sleep(500);
}

async function main() {
  for (const port of [API_PORT, CLIENT_PORT]) {
    if (portOwners(port).length) throw new Error(`Port ${port} is already in use; stop that process first.`);
  }
  if (only && !JOURNEYS.some((j) => j.name === only)) throw new Error(`Unknown journey "${only}". Available: ${JOURNEYS.map((j) => j.name).join(', ')}`);

  console.log('Starting stack (in-memory MongoDB, API :5000, Vite :5173)...');
  // NODE_ENV=test disables the API rate limiters so the journeys can log in repeatedly from one IP.
  // It also silences request logging. Nothing else changes; this is still the real app against a real (in-memory) MongoDB.
  start('server', process.execPath, [path.join('server', 'scripts', 'devMemory.js')], {
    NODE_ENV: 'test', PORT: String(API_PORT), DEV_ADMIN_EMAIL: ADMIN_EMAIL, DEV_ADMIN_PASSWORD: ADMIN_PASSWORD,
    CLIENT_URL: BASE, MONGODB_URI: '', // never inherit an Atlas URI; devMemory sets its own in-memory one
  });
  start('client', 'npm run dev --prefix client', [], {}, { shell: true });

  await waitFor('API health (database connected)', async () => {
    const r = await fetch(`http://localhost:${API_PORT}/api/health`);
    return r.status === 200 && (await r.json()).database === 'connected';
  }, 180000);
  await waitFor('Vite client + proxy', async () => (await fetch(`${BASE}/`)).status === 200 && (await fetch(`${BASE}/api/health`)).status === 200, 90000);
  console.log('Stack is up.\n');

  const ctx = createContext({ base: BASE, adminEmail: ADMIN_EMAIL, adminPassword: ADMIN_PASSWORD });
  const results = [];
  // Screenshots go first so they are taken against a clean database holding only the curated demo data.
  if (withScreenshots) {
    console.log('Screenshots');
    const started = Date.now();
    let error = null; let shots = [];
    try { shots = await require('./screenshots').run(ctx); } catch (e) { error = e; console.log(`    [ERROR] ${e.message}`); }
    results.push({ name: 'screenshots', passed: shots.length, error, secs: ((Date.now() - started) / 1000).toFixed(1) });
    console.log('');
  }

  for (const j of JOURNEYS.filter((x) => !only || x.name === only)) {
    console.log(`Journey: ${j.name}`);
    const t = new Checklist(j.name);
    const started = Date.now();
    let error = null;
    try { await j.run(ctx, t); } catch (e) { error = e; console.log(`    [ERROR] ${e.message}`); }
    results.push({ name: j.name, passed: t.passed, error, secs: ((Date.now() - started) / 1000).toFixed(1) });
    console.log('');
  }
  console.log('Summary');
  for (const r of results) console.log(`  ${r.error ? 'FAIL' : 'PASS'}  ${r.name.padEnd(20)} ${String(r.passed).padStart(3)} checks  ${r.secs}s${r.error ? `  -- ${r.error.message}` : ''}`);
  const failed = results.filter((r) => r.error).length;
  console.log(`\n${results.length - failed}/${results.length} journeys passed${failed ? `, ${failed} FAILED` : ''}.`);
  if (failed) console.log(`Server log: ${logs.server}\nClient log: ${logs.client}`);
  return failed ? 1 : 0;
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, async () => { await teardown(); process.exit(130); });

main()
  .then((code) => teardown().then(() => process.exit(code)))
  .catch(async (e) => { console.error(`\nE2E aborted: ${e.message}`); for (const [n, f] of Object.entries(logs)) { try { console.error(`--- ${n} log tail ---\n${fs.readFileSync(f, 'utf8').split('\n').slice(-15).join('\n')}`); } catch { /* ignore */ } } await teardown(); process.exit(1); });
