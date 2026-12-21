// Optional helper used only by the screenshot step to backdate demo data (the API always stamps "now").
// It connects to the throwaway in-memory mongod started by server/scripts/devMemory.js, found by scanning
// listening ports owned by a mongod.exe process. The `mongodb` driver is already installed under server/node_modules.
const { execSync } = require('child_process');
const path = require('path');

function findMongoPort() {
  const tl = execSync('tasklist /FI "IMAGENAME eq mongod*" /FO CSV /NH', { encoding: 'utf8' });
  const pids = new Set([...tl.matchAll(/"mongod[^"]*","(\d+)"/gi)].map((m) => m[1]));
  const net = execSync('netstat -ano -p tcp', { encoding: 'utf8' }).split('\n');
  for (const l of net) {
    const cols = l.trim().split(/\s+/);
    if (/LISTENING/i.test(l) && pids.has(cols[cols.length - 1])) return Number(cols[1].split(':').pop());
  }
  throw new Error('could not locate the in-memory mongod port');
}

async function connect() {
  const { MongoClient } = require(require.resolve('mongodb', { paths: [path.resolve(__dirname, '..', '..', 'server')] }));
  const client = new MongoClient(`mongodb://127.0.0.1:${findMongoPort()}/clouddesk?directConnection=true`);
  await client.connect();
  return { client, db: client.db('clouddesk') };
}
module.exports = { connect };
