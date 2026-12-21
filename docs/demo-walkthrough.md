# CloudDesk Demo Walkthrough (8-12 minutes)

## Before you start
- Fastest: `npm run dev:memory` (in-memory replica set, needs no Atlas). It prints an admin email (`admin@clouddesk.local`) and a one-run admin password in the server console. Open http://localhost:5173.
- Or use your Atlas setup: `npm run seed:admin` then `npm run dev`.
- Have a second browser profile or private window ready for the engineer.
- Keep `docs/architecture.md` open in a tab for diagrams.

## Script

### 1. Framing (1 min)
Say: "CloudDesk is a MERN incident tracker for cloud operations teams: report, assign, work and resolve incidents, with a full audit trail. Two roles: admin and engineer. I focused on correctness and security of the server, then built a clean SPA on top."

### 2. Register an engineer (1 min)
- Private window -> Register as "Demo Engineer".
- Say: self-registration always creates an `engineer`; the API rejects a `role` key (strict Zod schema), and admins are only created by the seed script, so there is no privilege-escalation path.

### 3. Admin dashboard (1.5 min)
- Log in as admin. Show Overview: stat cards, charts, recent activity, and the 7/14/30/90-day trend toggle.
- Say: stats come from `$facet` aggregations; trend arrays are zero-filled UTC days; validators bound `days` to 7-90.

### 4. Create and assign an incident (1.5 min)
- Create Incident: title, description (min 10 chars), category, priority. Submit; show the generated `INC-000x`.
- On Incident Details, assign to Demo Engineer.
- Say: `INC-` numbers come from an atomic `Counter` `$inc`; only admins can assign (the API returns 403 for engineers); assignee must exist and be active.

### 5. Engineer works it (2 min)
- Engineer window: My Assignments shows it (`assignedTo=me` filter). Open it, add a comment, change status to In Progress, then Resolved - note it requires resolution details.
- Try opening an unassigned incident as engineer: edit controls are hidden, and the server would answer 403 anyway.
- Say: UI hides controls via `canEditIncident`, but enforcement is server-side in the service.

### 6. Activity timeline (1 min)
- Show the timeline on the incident: created, assignment, comment, status, resolved.
- Say: audit records are written in the same MongoDB transaction as the change on replica sets/Atlas; on a standalone mongod it falls back to compensation and fails loudly (500) rather than silently skipping the audit.

### 7. Users and sessions (1.5 min)
- Admin -> Users: change a role, deactivate a user. Show you cannot deactivate yourself or the last admin.
- Back in the engineer window, do any action: signed out (401 / 403 deactivated).
- Say: JWT holds only `sub` and `tv`; role/active are read from the DB on each request; deactivation, role change, password change and logout bump `tokenVersion`, which invalidates old tokens.

### 8. Settings (0.5 min)
- Change name; mention password change re-issues the current cookie and logs out other sessions.

### 9. Close with testing and security (1 min)
- Run (or mention) `npm test`: Jest + Supertest against a real `mongod 7.0.14` via mongodb-memory-server; Vitest for the client.
- Mention Helmet, CORS single origin, rate limiting, 10kb body limit, strict schemas against NoSQL-operator injection, DB-down 503s, production env checks. Do not claim a formal audit.

## Likely questions and short answers
- **Why httpOnly cookie instead of localStorage JWT?** JS (and XSS) cannot read it. Trade-off: CSRF, mitigated by SameSite=Lax, JSON-only API with a single CORS origin; there is no CSRF token.
- **JWTs are stateless; how do you revoke?** `tokenVersion` on the user, compared on every request. Costs one DB read per request; buys instant revocation.
- **Why does logout revoke all sessions?** Simple, safe semantics from a single counter; the limitation is a logout on one device signs out the others.
- **How do you prevent NoSQL injection?** Zod strict schemas make every input a typed primitive or enum; bracket-style query keys are rejected; search input is regex-escaped; no raw `req.body` goes to Mongoose.
- **Why are transactions optional?** Atlas is a replica set so they work; a plain local mongod does not support them. `runInTransaction` detects it and falls back to best-effort compensation. Documented limitation.
- **Why is the incident counter outside the transaction?** To avoid serializing/aborting concurrent creates; cost: gaps in numbering.
- **How is role-based access enforced?** `requireAdmin` middleware for admin-only routes; ownership check (engineer must be the assignee) inside the incident service.
- **Why Express 5 / Mongoose 9 / Zod 4?** Current majors; Express 5 makes `req.query` read-only, so parsed values live on `req.validated`.
- **How would you scale it?** Indexes already cover list filters; add cursor pagination, caching of auth lookups, websockets for live updates, email notifications.
- **What is not done?** See "Known limitations" in the README (no password reset or email, no real-time updates, cross-site deployment needs a proxy).
