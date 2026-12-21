// Journey: an engineer works assigned incidents (intended-URL redirect, My Assignments, resolve flows).
module.exports = {
  name: 'engineer-resolve',
  async run(ctx, t) {
    const admin = await ctx.adminApi();
    const rhea = await ctx.ensureUser('Rhea Resolver', 'rhea@example.com');
    const mk = (title, priority) => ctx.createIncident(admin, { title, description: `Created by the e2e journey: ${title}`, priority, assignedTo: rhea._id });
    const i1 = await mk('Assigned: login latency spike', 'Medium');
    const i2 = await mk('Assigned: cache eviction storm', 'Critical');
    await mk('Assigned: queue backlog growing', 'Low');
    await mk('Assigned: cert expiry warning', 'High');
    const B = await ctx.launch();
    try {
      await B.go('/incidents?priority=High', 700);
      t.check('protected URL redirects to login', (await B.url()).startsWith('/login'));
      await B.type('Email', 'rhea@example.com'); await B.type('Password', ctx.userPassword); await B.clickBtn('Sign in');
      await B.waitFor("location.pathname !== '/login'"); await B.sleep(500);
      t.check('login returns to the intended URL', (await B.url()) === '/incidents?priority=High', await B.url());

      await B.go('/assignments'); await B.waitText('Assigned: login latency spike'); await B.sleep(500);
      t.check('My Assignments shows 4 rows', (await B.rows()).length === 4, `rows=${(await B.rows()).length}`);
      t.check('assignee filter hidden on My Assignments', !(await B.exists('Filter by assignee')));
      await B.click('[role=tab]', 'Resolved'); await B.sleep(800);
      t.check('Resolved tab is empty before any resolution', (await B.rows()).length === 0 && /No /.test(await B.text()));
      await B.click('[role=tab]', 'All', { exact: true });

      // Resolve through the Manage controls
      await B.go(`/incidents/${i1._id}`); await B.waitText('Manage'); await B.sleep(500);
      t.check('engineer sees Edit on assigned incident', await B.hasLink('Edit'));
      t.check('engineer has no Assignee control', !(await B.exists('Assignee')));
      t.check('engineer has no Delete button', !(await B.hasButton('Delete')));
      await B.select('Status', 'In Progress');
      t.check('status -> In Progress', await B.waitText('Status changed to In Progress.'));
      await B.select('Priority', 'High');
      t.check('priority -> High', await B.waitText('Priority changed to High.'));
      await B.select('Status', 'Resolved'); await B.clickBtn('Set Resolved');
      t.check('resolution details required', await B.waitText('Resolution details are required.'));
      await B.type('Resolution details (required for Resolved)', 'Raised connection pool size and restarted workers.');
      await B.clickBtn('Set Resolved');
      t.check('resolved toast', await B.waitText('Status changed to Resolved.'));
      await B.sleep(800);
      const d = await B.text();
      t.check('resolution card shows details', d.includes('Raised connection pool size'));
      t.check('activity has a resolved entry', /resolved/i.test(d.slice(d.lastIndexOf('Activity'))));

      // Resolve through the Edit form, then reopen
      await B.go(`/incidents/${i2._id}/edit`); await B.waitText('Update the incident details'); await B.sleep(400);
      t.check('engineer edit form has no Assignee select', !(await B.exists('Assignee')));
      await B.select('Status', 'Resolved'); await B.clickBtn('Save changes');
      t.check('edit form requires resolution details', await B.waitText('Resolution details are required'));
      await B.type('Resolution details', 'Tuned TTLs and added a cache warmer.'); await B.clickBtn('Save changes');
      t.check('edit resolve saved', await B.waitText('Incident updated.'));
      await B.onDetails(); await B.sleep(700);
      t.check('details show resolution', await B.has('Tuned TTLs and added a cache warmer.'));
      await B.select('Status', 'Open');
      t.check('reopen works', await B.waitText('Status changed to Open.'));

      await B.go('/assignments'); await B.waitText('Assigned: login latency spike');
      await B.click('[role=tab]', 'Resolved'); await B.sleep(800);
      t.check('Resolved tab now lists the resolved incident', (await B.rows()).length === 1);

      await B.clickLabel('Open user menu'); await B.sleep(250);
      await B.clickBtn('Log out').catch(() => B.click('[role=menuitem]', 'Log out'));
      t.check('user menu logout', await B.waitFor("location.pathname === '/login'"));
      const problems = B.takeProblems();
      t.check('no uncaught exceptions or 5xx responses', problems.length === 0, problems.join('; '));
    } finally { await B.close(); }
  },
};
