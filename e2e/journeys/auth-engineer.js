// Journey: registration, login/logout, route guards, and an engineer's create/comment flow.
module.exports = {
  name: 'auth-engineer',
  async run(ctx, t) {
    const admin = await ctx.adminApi();
    const olivia = await ctx.ensureUser('Olivia Other', 'olivia.auth@example.com');
    await ctx.createIncident(admin, { title: 'Seed: DB replica lag', description: 'Replica lag exceeding 30s on primary cluster.', category: 'Database', priority: 'High', assignedTo: olivia._id });
    const B = await ctx.launch();
    try {
      await B.go('/');
      t.check('unauthenticated / redirects to /login', (await B.url()).startsWith('/login'), await B.url());
      for (const p of ['/incidents', '/incidents/new', '/settings', '/users', '/assignments']) {
        await B.go(p, 600);
        t.check(`unauthenticated ${p} redirects to /login`, (await B.url()).startsWith('/login'), await B.url());
      }

      // Registration validation
      await B.go('/register');
      await B.clickBtn('Create account');
      t.check('empty register shows field errors', (await B.count('[role=alert]')) >= 3);
      await B.type('Full name', 'Eddie Engineer'); await B.type('Email', 'not-an-email'); await B.type('Password', 'short'); await B.type('Confirm password', 'different');
      await B.clickBtn('Create account'); await B.sleep(300);
      let text = await B.text();
      t.check('invalid email message', /valid email/i.test(text));
      t.check('short password message', /8 characters/i.test(text));
      t.check('password mismatch message', /match/i.test(text));
      await B.type('Email', 'olivia.auth@example.com'); await B.type('Password', ctx.userPassword); await B.type('Confirm password', ctx.userPassword);
      await B.clickBtn('Create account');
      t.check('duplicate email error shown', await B.waitFor("/already|registered|exists/i.test(document.body.innerText)"));
      await B.type('Email', 'eddie@example.com'); await B.clickBtn('Create account');
      t.check('register success lands on dashboard', await B.waitFor("location.pathname === '/'"));
      t.check('dashboard stats visible', await B.waitText('TOTAL INCIDENTS'));
      t.check('engineer sidebar has no Users link', !(await B.ev(`[...document.querySelectorAll('nav a')].some(a => a.innerText.trim() === 'Users')`)));
      await B.reload();
      t.check('session survives reload', (await B.url()) === '/' && (await B.waitText('TOTAL INCIDENTS')));

      // Logout / login
      t.check('logout returns to /login', await B.logout());
      await B.go('/incidents', 700);
      t.check('after logout /incidents redirects to /login', (await B.url()).startsWith('/login'));
      await B.type('Email', 'eddie@example.com'); await B.type('Password', 'WrongPass1!'); await B.clickBtn('Sign in');
      t.check('wrong password shows error', await B.waitFor("/invalid|incorrect/i.test(document.body.innerText)"));
      await B.type('Password', ctx.userPassword); await B.clickBtn('Sign in');
      t.check('correct password logs in', await B.waitFor("location.pathname !== '/login'"));

      // Create incident as engineer
      await B.go('/incidents/new');
      await B.clickBtn('Create incident'); await B.sleep(300);
      t.check('create form validation errors', (await B.count('[role=alert]')) >= 2);
      t.check('engineer has no Assignee control on create', !(await B.exists('Assignee')));
      await B.type('Title', 'Engineer: VPN gateway flapping'); await B.type('Description', 'The VPN gateway in eu-west drops sessions every few minutes.');
      await B.select('Category', 'Networking'); await B.select('Priority', 'High');
      await B.clickBtn('Create incident');
      t.check('create navigates to details', await B.onDetails(), await B.url());
      t.check('details show the title', await B.waitText('Engineer: VPN gateway flapping'));
      await B.typeTextarea('Investigating the VPN flaps now.');
      await B.clickBtn('Post comment');
      t.check('comment appears', await B.waitText('Investigating the VPN flaps now.'));
      t.check('activity lists creation', await B.waitText('created'));

      await B.go('/incidents');
      t.check('new incident is in the list', await B.waitText('Engineer: VPN gateway flapping'));

      // Permissions on someone else's incident
      await B.clickLink('Seed: DB replica lag'); await B.waitText('Replica lag');
      t.check('other incident shows read-only notice', await B.has('only an admin or the assigned engineer'));
      t.check('other incident has no Edit link', !(await B.hasLink('Edit')));
      t.check('other incident has no Delete button', !(await B.hasButton('Delete')));
      await B.go('/users');
      t.check('/users is forbidden for engineers', await B.waitFor("/access|forbidden|permission/i.test(document.body.innerText)"));
      await B.go('/does-not-exist');
      t.check('unknown route shows Not Found', await B.waitFor("/not found|404/i.test(document.body.innerText)"));
      await B.go('/assignments');
      t.check('My Assignments empty state', await B.waitFor("/no |nothing|empty/i.test(document.body.innerText)"));
      const problems = B.takeProblems();
      t.check('no uncaught exceptions or 5xx responses', problems.length === 0, problems.join('; '));
    } finally { await B.close(); }
  },
};
