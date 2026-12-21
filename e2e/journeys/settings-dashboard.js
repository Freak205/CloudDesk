// Journey: dashboard trend-range selector, profile update and password change.
module.exports = {
  name: 'settings-dashboard',
  async run(ctx, t) {
    await ctx.ensureUser('Sam Settings', 'sam@example.com');
    const NEW_PW = 'NewPassw0rd!2';
    const B = await ctx.launch();
    try {
      t.check('login', await B.login('sam@example.com', ctx.userPassword));
      await B.go('/'); await B.waitText('Last 14 days'); await B.sleep(700);
      for (const d of [7, 30, 90, 14]) {
        await B.clickBtn(`${d}d`, { exact: true });
        t.check(`trend range ${d}d updates the chart title`, await B.waitText(`Last ${d} days (UTC)`));
        await B.sleep(500);
      }
      const reqs = await B.ev(`performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('dashboard/charts')).map(n => n.split('?')[1])`);
      t.check('chart requests used days=7, 30 and 90', ['days=7', 'days=30', 'days=90'].every((x) => reqs.includes(x)), reqs.join(','));

      await B.go('/settings'); await B.waitText('Save profile'); await B.sleep(400);
      t.check('Save profile disabled until changed', await B.ev(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Save profile')).disabled`));
      await B.type('Full name', 'E'); await B.clickBtn('Save profile');
      t.check('short name rejected', await B.waitFor("/at least 2|between|name/i.test(document.body.innerText)"));
      await B.type('Full name', 'Sam Updated'); await B.clickBtn('Save profile');
      t.check('profile saved toast', await B.waitText('updated'));
      await B.sleep(500);
      t.check('header shows the new name', (await B.ev(`document.querySelector('header').innerText`)).includes('Sam Updated'));
      await B.reload(); await B.sleep(500);
      t.check('new name persists after reload', await B.has('Sam Updated'));

      await B.go('/settings'); await B.waitText('Update password');
      await B.clickBtn('Update password'); await B.sleep(300);
      t.check('empty password form shows validation', (await B.count('[role=alert]')) >= 1);
      await B.type('Current password', 'WrongOld1!'); await B.type('New password', NEW_PW); await B.type('Confirm new password', 'Mismatch123');
      await B.clickBtn('Update password'); await B.sleep(400);
      t.check('confirmation mismatch message', /match/i.test(await B.text()));
      await B.type('Confirm new password', NEW_PW); await B.clickBtn('Update password');
      t.check('wrong current password rejected', await B.waitFor("/incorrect|current password|invalid/i.test(document.body.innerText)"));
      t.check('still on /settings after rejection', (await B.url()) === '/settings');
      await B.type('Current password', ctx.userPassword); await B.clickBtn('Update password');
      t.check('password change succeeds', await B.waitFor("/password (has been )?(updated|changed)|updated/i.test(document.body.innerText)"));
      await B.sleep(500);
      t.check('logout', await B.logout());
      await B.type('Email', 'sam@example.com'); await B.type('Password', ctx.userPassword); await B.clickBtn('Sign in');
      t.check('old password rejected', await B.waitFor("/Invalid/.test(document.body.innerText)"));
      await B.type('Password', NEW_PW); await B.clickBtn('Sign in');
      t.check('new password works', await B.waitFor("location.pathname !== '/login'"), await B.url());
      const problems = B.takeProblems();
      t.check('no uncaught exceptions or 5xx responses', problems.length === 0, problems.join('; '));
    } finally { await B.close(); }
  },
};
