// Journey: 390px viewport - navigation drawer and no horizontal page overflow on every page.
module.exports = {
  name: 'mobile',
  async run(ctx, t) {
    const admin = await ctx.adminApi();
    const inc = await ctx.createIncident(admin, { title: 'Mobile check: slow API responses', description: 'Used by the mobile journey to open a details page.' });
    const M = await ctx.launch({ width: 390, height: 844, mobile: true });
    const drawer = () => M.ev(`(() => { const n = document.querySelector('aside[aria-label=Primary]'); if (!n) return null; const r = n.getBoundingClientRect(); return { left: r.left, right: r.right }; })()`);
    try {
      t.check('admin login (mobile)', await M.login(ctx.adminEmail, ctx.adminPassword));
      await M.clickLabel('Open navigation'); await M.sleep(500);
      t.check('drawer lists navigation', await M.has('My Assignments'));
      await M.clickLabel('Close navigation'); await M.sleep(500);
      const closed = await drawer();
      t.check('drawer closes', closed && closed.right <= 0, JSON.stringify(closed));
      await M.clickLabel('Open navigation'); await M.sleep(400);
      await M.click('aside[aria-label=Primary] a', 'Incidents', { exact: true }); await M.sleep(700);
      const after = await drawer();
      t.check('drawer closes after navigating', after && after.right <= 0);
      const pages = [['dashboard', '/'], ['incident list', '/incidents'], ['details', `/incidents/${inc._id}`], ['create', '/incidents/new'], ['edit', `/incidents/${inc._id}/edit`], ['assignments', '/assignments'], ['users', '/users'], ['settings', '/settings']];
      for (const [name, url] of pages) {
        await M.go(url, 1300);
        const o = await M.ev('({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })');
        t.check(`${name}: no horizontal page overflow`, o.sw <= o.cw, `${o.sw} > ${o.cw}`);
      }
      const problems = M.takeProblems();
      t.check('no uncaught exceptions or 5xx responses', problems.length === 0, problems.join('; '));
    } finally { await M.close(); }
  },
};
