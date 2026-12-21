// Seeds realistic, invented demo data through the real API, then captures README screenshots.
// Output: docs/screenshots/*.png (1440x900; mobile shot at 390px). No credentials are ever on screen:
// the login page is captured before anything is typed, and the settings password fields stay empty.
const path = require('path');
const fs = require('fs');
const { connect } = require('./lib/mongo');

const OUT = path.resolve(__dirname, '..', 'docs', 'screenshots');

const PEOPLE = [
  ['Priya Nair', 'priya.nair@example.com'],
  ['Marcus Lee', 'marcus.lee@example.com'],
  ['Sofia Alvarez', 'sofia.alvarez@example.com'],
  ['Daniel Okafor', 'daniel.okafor@example.com'],
  ['Hannah Weber', 'hannah.weber@example.com'],
];

// [title, description, category, priority, assignee (index in PEOPLE or null), status, resolution]
const INCIDENTS = [
  ['Primary database replica lagging by 45s', 'Replication lag on the orders cluster has climbed steadily since the nightly batch job started. Read-heavy dashboards are showing stale numbers.', 'Database', 'Critical', 0, 'In Progress'],
  ['Checkout API returning intermittent 502s', 'About 3% of checkout requests fail with 502 from the gateway. Errors correlate with pod restarts in the payments namespace.', 'Application', 'Critical', 1, 'In Progress'],
  ['VPN gateway dropping sessions in eu-west', 'Remote engineers report VPN sessions dropping every 10-15 minutes. Gateway logs show repeated rekey timeouts.', 'Networking', 'High', 0, 'Open'],
  ['TLS certificate for status page expires in 5 days', 'The wildcard certificate on the public status page is close to expiry and the auto-renew job has been failing silently.', 'Security', 'High', 2, 'Open'],
  ['Disk usage at 92% on log aggregation node', 'The logging node is running out of space because retention was never applied to the new index pattern.', 'Infrastructure', 'High', 3, 'In Progress'],
  ['Slow report generation for monthly invoices', 'Finance reports now take over 6 minutes to render, up from about 40 seconds last month.', 'Application', 'Medium', 1, 'Open'],
  ['Unusual login attempts from unknown regions', 'The auth service saw a burst of failed logins from several regions not seen before. No successful logins have been identified.', 'Security', 'High', 4, 'In Progress'],
  ['DNS resolution flapping for internal services', 'Internal service discovery intermittently fails to resolve for a few seconds, causing short retry storms.', 'Networking', 'Medium', null, 'Open'],
  ['Backup job skipped two nights in a row', 'The scheduled snapshot job reported success but produced no snapshot on the last two nights.', 'Infrastructure', 'Medium', 2, 'Open'],
  ['Cache eviction storm after deploy', 'Cache hit rate fell from 94% to 61% after the last release. Evictions spiked as TTLs were reset.', 'Application', 'Medium', 0, 'Resolved', 'Restored the previous TTL configuration and added a cache warmer to the deploy pipeline. Hit rate is back above 93%.'],
  ['Connection pool exhausted on reporting service', 'Reporting workers ran out of database connections during the morning peak and requests queued for up to 30 seconds.', 'Database', 'High', 3, 'Resolved', 'Raised the pool size from 20 to 60 and fixed a leak in the export handler that held connections open.'],
  ['Misconfigured firewall rule blocking monitoring probes', 'Synthetic monitoring probes from the new region were blocked, producing false downtime alerts.', 'Networking', 'Low', 4, 'Closed', 'Added the probe CIDR range to the allow list. Closed after two quiet days.'],
  ['Request for read-only access to staging metrics', 'The QA team needs read-only access to staging dashboards for the upcoming load test.', 'Other', 'Low', null, 'Open'],
  ['Kubernetes node pool autoscaler not scaling down', 'Idle nodes stay up long after load drops, which is inflating the monthly bill.', 'Infrastructure', 'Low', 1, 'Open'],
];

const COMMENTS = [
  [0, 'Confirmed the lag started right when the nightly batch kicked off. Checking long-running transactions on the primary.'],
  [1, 'Found two long transactions holding replication slots. I can kill them but want a second pair of eyes first.'],
  [0, 'Go ahead. I paused the batch job so lag should start dropping within a few minutes.'],
  [2, 'FYI the dashboards team is seeing stale data from this too, so please post an update when it recovers.'],
];

async function seed(ctx) {
  const admin = await ctx.adminApi();
  const people = [];
  for (const [name, email] of PEOPLE) {
    const api = ctx.newApi();
    const r = await api.post('/auth/register', { name, email, password: ctx.userPassword });
    if (r.status !== 201 && r.status !== 409) throw new Error(`register ${email}: ${r.status}`);
    if (r.status === 409) await api.login(email, ctx.userPassword);
    people.push({ name, email, id: r.json?.user?._id, api });
  }
  if (people.some((p) => !p.id)) {
    const list = (await admin.get('/users?limit=100')).json.users;
    for (const p of people) p.id = list.find((u) => u.email === p.email)._id;
  }
  const created = [];
  for (const [title, description, category, priority, who, status, resolution] of INCIDENTS) {
    const inc = await ctx.createIncident(admin, { title, description, category, priority, ...(who !== null ? { assignedTo: people[who].id } : {}) });
    if (status !== 'Open') {
      const body = { status, ...(resolution ? { resolutionDetails: resolution } : {}) };
      const r = await admin.put(`/incidents/${inc._id}`, body);
      if (r.status !== 200) throw new Error(`status update failed: ${r.status} ${JSON.stringify(r.json)}`);
    }
    created.push(inc);
  }
  // Rich details page on the first incident: comments from several people plus priority/status activity.
  const featured = created[0];
  for (const [who, content] of COMMENTS) {
    const r = await people[who].api.post(`/incidents/${featured._id}/comments`, { content });
    if (r.status !== 201) throw new Error(`comment failed: ${r.status}`);
  }
  await admin.put(`/incidents/${featured._id}`, { priority: 'High' });
  await admin.put(`/incidents/${featured._id}`, { priority: 'Critical' });
  return { featured, people, created };
}

// Spread the demo incidents over the last ~10 days (oldest first, same order as the INC numbers) so the
// dashboard trend chart has a meaningful shape, and age their comments/activity to match.
const DAY = 24 * 3600 * 1000;
const AGE_DAYS = [10, 9, 9, 8, 7, 6, 5, 5, 4, 3, 3, 2, 1, 0];
async function backdate(created) {
  const { client, db } = await connect();
  try {
    const now = Date.now();
    for (let i = 0; i < created.length; i++) {
      const _id = new (require(require.resolve('mongodb', { paths: [path.resolve(__dirname, '..', 'server')] })).ObjectId)(created[i]._id);
      const createdAt = new Date(now - AGE_DAYS[i] * DAY - (14 - i) * 600000 - 2 * 3600 * 1000);
      const inc = await db.collection('incidents').findOne({ _id });
      const span = Math.min(now - createdAt.getTime() - 60000, 6 * 3600 * 1000);
      const set = { createdAt, updatedAt: new Date(createdAt.getTime() + span) };
      if (inc.resolvedAt) set.resolvedAt = set.updatedAt;
      await db.collection('incidents').updateOne({ _id }, { $set: set });
      for (const coll of ['activities', 'comments']) {
        const docs = await db.collection(coll).find({ incident: _id }).sort({ createdAt: 1 }).toArray();
        const step = Math.min(15 * 60000, span / (docs.length + 1));
        for (let k = 0; k < docs.length; k++) {
          const at = new Date(createdAt.getTime() + step * (k + 1));
          await db.collection(coll).updateOne({ _id: docs[k]._id }, { $set: { createdAt: at, updatedAt: at } });
        }
      }
    }
  } finally { await client.close(); }
}

async function run(ctx) {
  fs.mkdirSync(OUT, { recursive: true });
  const shots = [];
  const take = async (B, file, opts) => { await B.screenshot(path.join(OUT, file), opts); shots.push(file); console.log(`    [shot] ${file}`); };
  console.log('  seeding demo data via the API...');
  const { featured, people, created } = await seed(ctx);
  try { await backdate(created); } catch (e) { console.log('    [warn] could not backdate demo data (' + e.message + '); trend chart will show a single day'); }

  const B = await ctx.launch({ width: 1440, height: 900 });
  try {
    await B.go('/login', 1200);
    await take(B, '01-login.png');

    if (!(await B.login(ctx.adminEmail, ctx.adminPassword))) throw new Error('admin login failed');
    await B.go('/'); await B.waitText('TOTAL INCIDENTS');
    await B.waitFor("document.querySelectorAll('.recharts-surface').length >= 2");
    await B.sleep(2000);
    await take(B, '02-dashboard.png', { fullPage: true });

    await B.go('/incidents'); await B.waitText('Primary database replica lagging'); await B.sleep(1000);
    await take(B, '03-incidents.png');

    await B.go(`/incidents/${featured._id}`);
    await B.waitText('Activity'); await B.waitText('Go ahead. I paused the batch job'); await B.sleep(1000);
    await take(B, '04-incident-details.png', { fullPage: true });

    await B.go('/incidents/new'); await B.waitText('Create incident');
    await B.type('Title', 'Object storage latency elevated in us-east');
    await B.type('Description', 'Read latency on the primary object storage bucket has doubled in the last hour. Uploads are unaffected so far.');
    await B.select('Category', 'Infrastructure'); await B.select('Priority', 'High');
    await B.sleep(500);
    await take(B, '05-create-incident.png');

    await B.go('/users'); await B.waitText('Priya Nair'); await B.sleep(800);
    await take(B, '07-users.png');

    await B.go('/settings'); await B.waitText('Save profile'); await B.sleep(800);
    await take(B, '08-settings.png', { fullPage: true });

    await B.logout();
    if (!(await B.login(people[0].email, ctx.userPassword))) throw new Error('engineer login failed');
    await B.go('/assignments'); await B.waitText('Primary database replica lagging'); await B.sleep(1000);
    await take(B, '06-my-assignments.png');
    const problems = B.takeProblems();
    if (problems.length) throw new Error(`browser problems while capturing: ${problems.join('; ')}`);
  } finally { await B.close(); }

  const M = await ctx.launch({ width: 390, height: 844, mobile: true });
  try {
    if (!(await M.login(ctx.adminEmail, ctx.adminPassword))) throw new Error('mobile login failed');
    await M.go('/'); await M.waitText('TOTAL INCIDENTS');
    await M.waitFor("document.querySelectorAll('.recharts-surface').length >= 1");
    await M.sleep(2000);
    await take(M, '09-dashboard-mobile.png', { fullPage: true });
  } finally { await M.close(); }
  return shots;
}

module.exports = { run, OUT };
