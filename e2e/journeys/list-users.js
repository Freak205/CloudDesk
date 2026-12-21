// Journey: incident list (pagination/sort/filter/search) and admin user management.
module.exports = {
  name: 'list-users',
  async run(ctx, t) {
    const admin = await ctx.adminApi();
    const olivia = await ctx.ensureUser('Olivia Other', 'olivia.users@example.com');
    const eddie = await ctx.ensureUser('Eddie Engineer', 'eddie.users@example.com');
    const P = ['Low', 'Medium', 'High', 'Critical'];
    const C = ['Infrastructure', 'Networking', 'Database', 'Application', 'Security', 'Other'];
    for (let i = 1; i <= 14; i++) {
      await ctx.createIncident(admin, {
        title: `Bulk incident ${String(i).padStart(2, '0')} ${['cpu', 'dns', 'disk', 'tls'][i % 4]}`,
        description: `Bulk generated incident number ${i} for pagination tests.`,
        category: C[i % 6], priority: P[i % 4], ...(i % 3 === 0 ? { assignedTo: eddie._id } : {}),
      });
    }
    const B = await ctx.launch();
    const num = (row) => Number(/INC-(\d+)/.exec(row)?.[1]);
    const roleOf = (name) => B.ev(`document.querySelector('select[aria-label="Role for ${name}"]').value`);
    try {
      t.check('admin login', await B.login(ctx.adminEmail, ctx.adminPassword));
      await B.go('/incidents'); await B.waitText('Bulk incident'); await B.sleep(500);
      let r = await B.rows();
      t.check('list has rows', r.length > 0);
      t.check('pagination shown', /Page \d+ of \d+/.test(await B.text()));
      await B.clickLabel('Next page'); await B.sleep(900);
      t.check('page 2 differs from page 1', (await B.rows())[0] !== r[0] && /Page 2 of/.test(await B.text()));
      await B.clickLabel('Previous page'); await B.sleep(700);
      await B.select('Sort incidents', 'Priority (high to low)'); await B.sleep(900); r = await B.rows();
      t.check('priority desc starts with Critical', /Critical/.test(r[0]) && /Critical/.test(r[1]));
      await B.select('Sort incidents', 'Priority (low to high)'); await B.sleep(900); r = await B.rows();
      t.check('priority asc starts with Low', /Low/.test(r[0]));
      await B.select('Sort incidents', 'Oldest first'); await B.sleep(900); const oldest = num((await B.rows())[0]);
      await B.select('Sort incidents', 'Newest first'); await B.sleep(900); const newest = num((await B.rows())[0]);
      t.check('oldest-first and newest-first differ in the right direction', oldest < newest, `${oldest} < ${newest}`);
      await B.select('Filter by priority', 'Critical'); await B.sleep(900); r = await B.rows();
      t.check('priority filter shows only Critical', r.length > 0 && r.every((x) => /Critical/.test(x)));
      await B.clickBtn('Clear'); await B.sleep(900);
      await B.type('Search incidents', 'dns'); await B.sleep(1200); r = await B.rows();
      t.check('search "dns" matches only dns rows', r.length > 0 && r.every((x) => /dns/i.test(x)), `n=${r.length}`);
      await B.type('Search incidents', 'zzzzqqq'); await B.sleep(1200);
      t.check('search with no match shows empty state', /no incidents|no results|nothing/i.test(await B.text()));
      await B.clickBtn('Clear'); await B.sleep(800);
      await B.waitText('Bulk incident'); await B.clickLink('Bulk incident');
      t.check('title link opens details', await B.onDetails());

      // User management
      await B.go('/users'); await B.waitText('Olivia Other'); await B.sleep(500);
      t.check('users table lists users', (await B.rows()).length >= 3);
      await B.type('Search users', 'CloudDesk Admin'); await B.sleep(1000);
      t.check('own role select is disabled', await B.ev(`document.querySelector('select[aria-label="Role for CloudDesk Admin"]').disabled`));
      t.check('no Deactivate on own row', !(await B.rows()).find((x) => x.includes('CloudDesk Admin'))?.includes('Deactivate'));
      await B.type('Search users', 'olivia.users'); await B.sleep(1000);
      t.check('user search narrows to one row', (await B.rows()).length === 1);
      await B.select('Role for Olivia Other', 'Admin');
      t.check('role change asks for confirmation', await B.waitText('Change role?'));
      await B.click('[role=alertdialog] button', 'Cancel'); await B.sleep(400);
      t.check('cancel keeps engineer role', (await roleOf('Olivia Other')) === 'engineer');
      await B.select('Role for Olivia Other', 'Admin'); await B.waitText('Change role?'); await B.click('[role=alertdialog] button', 'Change role'); await B.sleep(900);
      t.check('role changed to admin', (await roleOf('Olivia Other')) === 'admin');
      await B.select('Role for Olivia Other', 'Engineer'); await B.waitText('Change role?'); await B.click('[role=alertdialog] button', 'Change role'); await B.sleep(900);
      t.check('role changed back to engineer', (await roleOf('Olivia Other')) === 'engineer');
      await B.clickBtn('Deactivate');
      t.check('deactivate asks for confirmation', await B.waitText('Deactivate user?'));
      await B.click('[role=alertdialog] button', 'Deactivate'); await B.sleep(900);
      t.check('user shown as Inactive', /Inactive/.test(await B.text()));
      await B.select('Filter by status', 'Inactive'); await B.sleep(900);
      t.check('inactive filter shows the user', (await B.rows()).length === 1);
      await B.select('Filter by status', 'All statuses'); await B.clickBtn('Clear'); await B.sleep(700);
      await B.type('Search users', 'olivia.users'); await B.sleep(900);
      await B.clickBtn('Activate', { exact: true }); await B.waitText('Activate user?'); await B.click('[role=alertdialog] button', 'Activate'); await B.sleep(900);
      const row = (await B.rows())[0];
      t.check('user reactivated', /Active/.test(row) && !/Inactive/.test(row), row);
      await B.type('Search users', 'nobodymatches'); await B.sleep(1000);
      t.check('users empty state', await B.has('No users found'));
      const problems = B.takeProblems();
      t.check('no uncaught exceptions or 5xx responses', problems.length === 0, problems.join('; '));
    } finally { await B.close(); }

    // A user deactivated mid-session is kicked out and cannot log back in.
    const victim = await ctx.ensureUser('Victor Mid', 'victor@example.com');
    const V = await ctx.launch();
    try {
      t.check('victim login', await V.login('victor@example.com', ctx.userPassword));
      await V.go('/incidents'); await V.waitText('Bulk incident');
      const res = await admin.patch(`/users/${victim._id}/status`, { isActive: false });
      t.check('admin deactivates user via API', res.status === 200);
      await V.clickLink('Bulk incident'); await V.sleep(1500);
      t.check('deactivated user is sent to /login', (await V.url()).startsWith('/login'), await V.url());
      await V.type('Email', 'victor@example.com'); await V.type('Password', ctx.userPassword); await V.clickBtn('Sign in');
      t.check('deactivated login shows a message', await V.waitFor("/deactivated|disabled|inactive|not active/i.test(document.body.innerText)"));
      const me = (await admin.get('/auth/me')).json.user;
      const selfOff = await admin.patch(`/users/${me._id}/status`, { isActive: false });
      t.check('admin cannot deactivate self (API)', selfOff.status >= 400, String(selfOff.status));
    } finally { await V.close(); }
  },
};
