// Drive a headless Google Chrome over the DevTools protocol using only Node built-ins
// (global fetch + WebSocket + child_process). No Playwright/Puppeteer.
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DEBUG_PORT = Number(process.env.E2E_CHROME_PORT) || 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const liveChrome = new Set();
function killTree(pid) {
  try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); } catch { /* already gone */ }
}

// Script fragments run inside the page. React tracks input values itself, so we must use the native
// value setter and dispatch a bubbling event for controlled inputs to notice the change.
const setValueJs = (target, v) => `(() => { const f = ${target}; const proto = f.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : f.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(f, ${JSON.stringify(v)}); f.dispatchEvent(new Event(f.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`;

async function launch({ base, width = 1366, height = 900, mobile = false } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'clouddesk-e2e-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`, `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  liveChrome.add(proc.pid);
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
    if (!target) await sleep(250);
  }
  if (!target) { killTree(proc.pid); throw new Error(`Chrome did not start (CHROME_PATH=${CHROME})`); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

  let id = 0;
  const pending = new Map();
  const problems = [];
  const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result || msg.error); pending.delete(msg.id); return; }
    const p = msg.params;
    if (msg.method === 'Runtime.exceptionThrown') problems.push(`EXCEPTION ${(p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 200)}`);
    if (msg.method === 'Network.responseReceived' && p.response.status >= 500 && p.response.url.includes('/api/')) problems.push(`HTTP ${p.response.status} ${p.response.url}`);
    if (msg.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await viewport(width, height);

  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`eval: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result?.value;
  };
  const visible = `e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'`;
  // Field lookup: <label> text (ignoring trailing " *"), falling back to aria-label / placeholder.
  const findField = (label, idx = 0) => `(() => { const norm = s => s.replace(/\\s*\\*\\s*$/, '').trim(); const ls = [...document.querySelectorAll('label')].filter(l => norm(l.innerText) === ${JSON.stringify(label)}); let el = ls[${idx}] && document.getElementById(ls[${idx}].htmlFor); if (!el) el = [...document.querySelectorAll('[aria-label],[placeholder]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} || e.placeholder === ${JSON.stringify(label)})[${idx}]; return el; })()`;

  const B = {
    base, problems, sleep, ev, send,
    takeProblems() { const p = [...new Set(problems)]; problems.length = 0; return p; },
    async screenshot(file, { fullPage = false } = {}) {
      if (fullPage) {
        const h = await ev('Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)');
        await viewport(width, Math.max(height, Math.min(h, 4000)));
        await sleep(300);
      }
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      if (fullPage) await viewport(width, height);
      return file;
    },
    async go(url, wait = 800) { await send('Page.navigate', { url: base + url }); await sleep(wait); },
    async reload(wait = 1200) { await send('Page.reload'); await sleep(wait); },
    url: () => ev('location.pathname + location.search'),
    text: () => ev('document.body.innerText'),
    has: async (t) => (await B.text()).includes(t),
    async waitFor(expr, timeout = 7000) {
      const start = Date.now();
      while (Date.now() - start < timeout) { try { if (await ev(`!!(${expr})`)) return true; } catch { /* page navigating */ } await sleep(150); }
      return false;
    },
    waitText: (t, timeout) => B.waitFor(`document.body.innerText.includes(${JSON.stringify(t)})`, timeout),
    waitGone: (t, timeout) => B.waitFor(`!document.body.innerText.includes(${JSON.stringify(t)})`, timeout),
    onDetails: (t = 7000) => B.waitFor('/^\\/incidents\\/[a-f0-9]{24}$/.test(location.pathname)', t),
    // Click the first visible element matching `sel` whose text includes (or equals, if exact) `text`.
    async click(sel, text, { exact = false } = {}) {
      const ok = await ev(`(() => { const t = ${JSON.stringify(text ?? null)}; const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(${visible}); const el = els.find(e => t === null || (${exact} ? e.innerText.trim() === t : (e.innerText || e.getAttribute('aria-label') || '').includes(t))); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`);
      if (!ok) throw new Error(`click: no "${sel}" with text "${text}"`);
      await sleep(250);
    },
    clickBtn: (text, opts) => B.click('button,[role=button]', text, opts),
    clickLink: (text, opts) => B.click('a', text, opts),
    async clickLabel(label) {
      const ok = await ev(`(() => { const el = document.querySelector('[aria-label=${JSON.stringify(label)}]'); if (!el) return false; el.click(); return true; })()`);
      if (!ok) throw new Error(`clickLabel: no [aria-label="${label}"]`);
      await sleep(250);
    },
    async type(label, value, idx = 0) {
      const ok = await ev(`(() => { const el = ${findField(label, idx)}; if (!el) return false; el.scrollIntoView({ block: 'center' }); ${setValueJs('el', value)}; return true; })()`);
      if (!ok) throw new Error(`type: no field "${label}"`);
    },
    // First <textarea> on the page (the comment box has no label).
    async typeTextarea(value) { await ev(`(() => { const el = document.querySelector('textarea'); ${setValueJs('el', value)}; })()`); },
    async select(label, optionText, idx = 0) {
      const r = await ev(`(() => { const el = ${findField(label, idx)}; if (!el) return 'nofield'; const o = [...el.options].find(o => o.text === ${JSON.stringify(optionText)} || o.text.startsWith(${JSON.stringify(optionText)})); if (!o) return 'nooption:' + [...el.options].map(o => o.text).join('|'); ${setValueJs('el', '__X__').replace('"__X__"', 'o.value')}; return true; })()`);
      if (r !== true) throw new Error(`select "${label}" = "${optionText}": ${r}`);
      await sleep(250);
    },
    value: (label, idx = 0) => ev(`(() => { const el = ${findField(label, idx)}; return el ? el.value : null; })()`),
    exists: (label, idx = 0) => ev(`!!${findField(label, idx)}`),
    count: (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    rows: () => ev(`[...document.querySelectorAll('tbody tr')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())`),
    hasLink: (text) => ev(`[...document.querySelectorAll('a')].some(a => a.innerText.trim() === ${JSON.stringify(text)})`),
    hasButton: (text) => ev(`[...document.querySelectorAll('button')].some(b => b.innerText.trim() === ${JSON.stringify(text)})`),
    async login(email, password) {
      await B.go('/login', 700);
      await B.type('Email', email); await B.type('Password', password); await B.clickBtn('Sign in');
      return B.waitFor("location.pathname !== '/login'", 6000);
    },
    async logout() { await B.clickLabel('Log out'); return B.waitFor("location.pathname === '/login'", 6000); },
    async close() {
      try { ws.close(); } catch { /* ignore */ }
      killTree(proc.pid); liveChrome.delete(proc.pid);
      await sleep(300);
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* chrome may still hold files; temp dir */ }
    },
  };
  return B;
}

const closeAll = () => { for (const pid of liveChrome) killTree(pid); liveChrome.clear(); };
module.exports = { launch, sleep, killTree, closeAll, CHROME };
