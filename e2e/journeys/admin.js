// Journey: admin creates, assigns, changes priority/status, edits and deletes an incident.
module.exports = {
  name: 'admin',
  async run(ctx, t) {
    await ctx.ensureUser('Adrian Assignee', 'adrian@example.com');
    const B = await ctx.launch();
    const stats = async () => {
      await B.go('/'); await B.waitText('TOTAL INCIDENTS'); await B.sleep(700);
      const lines = (await B.text()).split('\n').map((x) => x.trim()).filter(Boolean);
      const g = (l) => Number(lines[lines.indexOf(l) + 1]);
      return { total: g('TOTAL INCIDENTS'), open: g('OPEN') };
    };
    try {
      t.check('admin login', await B.login(ctx.adminEmail, ctx.adminPassword));
      const before = await stats();
      t.check('sidebar shows Users for admin', await B.ev(`[...document.querySelectorAll('nav a')].some(a => a.innerText.trim() === 'Users')`));

      await B.go('/incidents/new');
      t.check('admin has Assignee control on create', await B.exists('Assignee'));
      await B.type('Title', 'Admin: Disk full on app-03'); await B.type('Description', 'Disk usage at 98% on app-03, logs are rotating poorly.');
      await B.select('Category', 'Infrastructure'); await B.select('Priority', 'Critical');
      await B.clickBtn('Create incident');
      t.check('admin create navigates to details', await B.onDetails());
      await B.waitText('Admin: Disk full on app-03');
      const url = await B.url();
      const after = await stats();
      t.check('dashboard total increased by 1', after.total === before.total + 1, `${before.total} -> ${after.total}`);

      await B.go(url); await B.waitText('Manage'); await B.sleep(500);
      await B.select('Assignee', 'Adrian Assignee');
      t.check('assign toast', await B.waitText('Incident assigned.'));
      t.check('assignee shown', await B.waitText('adrian@example.com'));
      await B.select('Priority', 'High');
      t.check('priority toast', await B.waitText('Priority changed to High.'));
      await B.select('Status', 'In Progress');
      t.check('status toast', await B.waitText('Status changed to In Progress.'));
      await B.select('Status', 'Resolved'); await B.sleep(300);
      t.check('resolution box appears', await B.has('Resolution details (required for Resolved)'));
      await B.clickBtn('Set Resolved');
      t.check('resolution required validation', await B.waitText('Resolution details are required.'));
      await B.clickBtn('Cancel');
      t.check('cancel hides resolution box', !(await B.has('Resolution details (required')));
      t.check('status select reverts to In Progress', (await B.value('Status')) === 'In Progress');
      await B.typeTextarea('Admin comment: freeing space.');
      await B.clickBtn('Post comment');
      t.check('admin comment posted', await B.waitText('Admin comment: freeing space.'));
      await B.sleep(700);
      const full = await B.text(); const activity = full.slice(full.lastIndexOf('Activity'));
      t.check('activity records assignment, priority and status', /assign/i.test(activity) && /priority/i.test(activity) && /status/i.test(activity));

      // Edit form
      await B.clickLink('Edit'); await B.waitText('Update the incident details');
      t.check('edit form is prefilled', (await B.value('Title')) === 'Admin: Disk full on app-03');
      await B.type('Title', 'Admin: Disk full on app-03 (edited)'); await B.clickBtn('Save changes');
      t.check('edit saved toast', await B.waitText('Incident updated.'));
      t.check('details show edited title', await B.waitText('(edited)'));
      await B.clickLink('Edit'); await B.waitText('Update the incident details');
      await B.type('Title', 'ab'); await B.clickBtn('Save changes');
      t.check('edit title validation', await B.waitText('Title must be 3-150'));

      // Delete (cancel, then confirm)
      await B.go(url); await B.waitText('Manage');
      await B.clickBtn('Delete', { exact: true });
      t.check('delete confirmation opens', await B.waitText('Delete incident?'));
      await B.click('[role=alertdialog] button', 'Cancel'); await B.sleep(300);
      t.check('cancel keeps incident', !(await B.has('Delete incident?')) && (await B.url()) === url);
      await B.clickBtn('Delete', { exact: true }); await B.waitText('Delete incident?');
      await B.click('[role=alertdialog] button', 'Delete incident');
      t.check('delete returns to list', await B.waitFor("location.pathname === '/incidents'"));
      t.check('deleted toast', await B.waitText('deleted.'));
      const end = await stats();
      t.check('dashboard total back to original', end.total === before.total, `${end.total} vs ${before.total}`);
      const problems = B.takeProblems();
      t.check('no uncaught exceptions or 5xx responses', problems.length === 0, problems.join('; '));
    } finally { await B.close(); }
  },
};
