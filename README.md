# CloudDesk

Cloud Operations & Incident Management Platform built with the MERN stack (MongoDB, Express 5, React 19, Node.js).
Submitted as a technical assessment project for Frigga Cloud Labs.

## Description
CloudDesk lets a cloud operations team report, triage, assign, work on and resolve incidents. Admins manage people and assignments; engineers work the incidents assigned to them. Every change is recorded in a per-incident activity timeline, and a dashboard summarizes the state of operations.

## Problem statement
Ops teams often track outages and issues in chat threads and spreadsheets: ownership is unclear, history is lost and nobody can see what is critical. CloudDesk gives a single source of truth with ownership, enforced workflow rules (an incident cannot be resolved without resolution details), role-based permissions and an audit trail.

## Key features
- Email/password authentication with server-side session revocation; self-registration creates engineers only.
- Incidents with auto-numbered ids (`INC-0001`), priority, status, category, assignee, resolution details.
- Filtering, search, sorting (including by severity) and pagination on the incident list; "My Assignments" view.
- Comments and a per-incident activity timeline (created, updated, status/priority/assignment changes, comments, resolution).
- Dashboard: totals, critical and unassigned counts, priority and status charts, creation/resolution trends over 7/14/30/90 days, recent activity.
- Admin user management: change roles, activate/deactivate, protection of the last active admin.
- Settings: update name, change password.

## Roles and permissions

| Capability | Admin | Engineer |
|---|---|---|
| Register / log in | Admin accounts are created only by `npm run seed:admin` | Self-registration always creates an engineer |
| View dashboard, incidents, comments, activity | Yes | Yes |
| Create incidents | Yes (may assign at creation) | Yes (cannot set an assignee) |
| Edit an incident (fields, status, priority, resolution) | Any incident | Only incidents currently assigned to them |
| Assign / reassign / unassign | Yes | No |
| Delete incidents (cascades comments and activity) | Yes | No |
| Add comments | Any incident | Any incident |
| Manage users (list, change role, activate/deactivate) | Yes | No |
| Edit own name / password | Yes | Yes |

## Tech stack
- Server: Node >= 20, Express 5, Mongoose 9, Zod 4, jsonwebtoken, bcryptjs, helmet, cors, cookie-parser, express-rate-limit, morgan.
- Client: React 19, React Router 7, Vite 8, Tailwind CSS 4, axios, Recharts, lucide-react.
- Tests: Jest 30 + Supertest + mongodb-memory-server (server); Vitest + Testing Library + jsdom (client).

## Architecture overview
```
React SPA (Vite)  --/api (proxy in dev)-->  Express API  -->  MongoDB
                                             routes -> validators -> controllers -> services -> models
```
Full detail (middleware order, auth flow, transaction flow, frontend structure): [docs/architecture.md](docs/architecture.md).

## Folder structure
```
CloudDesk/
  package.json            root scripts (dev, test, build, seed:admin, e2e)
  client/                 React app
    src/api  components  context  hooks  pages  utils  test
  server/
    src/config            env.js, db.js
    src/middleware        auth, db-down 503, errors, rate limiters, validation
    src/models            User, Incident, Comment, Activity, Counter
    src/validators        Zod schemas
    src/services          business logic (incidents, users, comments, dashboard, tokens, activity, admin seed)
    src/controllers  routes  utils
    scripts/              seedAdmin.js, devMemory.js
    tests/                Jest suites
  docs/                   api-contract.md, architecture.md, demo-walkthrough.md, code0-development-log.md, screenshots/
```

## Database models and relationships
- **User**: `name`, `email` (unique, lowercase), `password` (bcrypt hash, `select:false`), `role` (`admin|engineer`, default engineer), `isActive`, `tokenVersion` (session revocation counter, never serialized), timestamps. Index: `{role, isActive}`.
- **Incident**: `incidentId` (unique, immutable, `INC-####`), `title`, `description`, `priority`, `priorityRank` (derived 1-4, hidden), `status`, `category`, `reportedBy` -> User, `assignedTo` -> User|null, `resolutionDetails`, `resolvedAt`, timestamps. Indexes: `{status,priority}`, `{assignedTo,status}`, `{reportedBy}`, `{createdAt}`, `{category}`, `{priorityRank,createdAt}`, text index on title+description. Hooks generate the id, derive rank, and require resolution details for Resolved/Closed.
- **Comment**: `incident` -> Incident, `author` -> User, `content` (1-2000). Indexes: `{incident}`, `{incident, createdAt}`.
- **Activity**: `incident` -> Incident, `performedBy` -> User, `action` (enum), `description`, `previousValue`, `newValue`, `createdAt`. Indexes: `{incident, createdAt desc}`, `{createdAt desc}`.
- **Counter**: `_id` = sequence name (`incident`), `seq`; incremented atomically with `$inc` to build `INC-####`.

Relationships: User 1-N Incident (reporter and assignee), Incident 1-N Comment, Incident 1-N Activity. Mongo has no foreign keys; services verify references.

## Authentication and security approach
- JWT in an httpOnly cookie (`clouddesk_token`), `SameSite=Lax`, `Secure` when `NODE_ENV=production`. No token in JS-accessible storage.
- The token holds only the user id and a session version (`tv`). On every request the user is loaded from MongoDB: role and active status come from the DB, never from the token or client. A token whose `tv` differs from `User.tokenVersion` is rejected (401).
- `tokenVersion` is incremented on logout, password change, role change and deactivation. Logout therefore revokes all of that user's sessions, not just the current browser. A password change re-issues the cookie for the current session.
- Passwords hashed with bcrypt (10 rounds); login returns the same error for unknown email and wrong password and equalizes timing with a dummy hash.
- Zod strict validation on bodies and the incident list query: unknown or bracket-style keys (e.g. `status[$ne]`) are rejected; search text is regex-escaped; ids are format-checked.
- Rate limiting: general 1000 per 15 min per IP (`RATE_LIMIT_MAX`), 20 on register+login, 10 on profile update; 429 responses are JSON.
- Helmet headers, CORS restricted to `CLIENT_URL` with credentials, 10kb body limit.
- If MongoDB is unreachable, API routes answer 503 immediately and `/api/health` reports `degraded`; initial connection retries 3 times, and in production a failed connection exits the process. Connection errors are redacted of credentials.
- Production startup checks: `JWT_SECRET` must exist, not be a placeholder, and be >= 32 chars; `MONGODB_URI` must be a real `mongodb://` or `mongodb+srv://` string. Unexpected 500 messages are masked in production.
- This is a defensive implementation with tests, not a professionally audited or penetration-tested system.

## API endpoints (summary)
Full request/response shapes: [docs/api-contract.md](docs/api-contract.md).

| Area | Endpoints |
|---|---|
| Health | `GET /api/health` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Incidents | `GET /api/incidents`, `POST /api/incidents`, `GET /api/incidents/:id`, `PUT /api/incidents/:id`, `DELETE /api/incidents/:id` (admin) |
| Comments / activity | `GET\|POST /api/incidents/:id/comments`, `GET /api/incidents/:id/activity` |
| Users | `GET /api/users/assignable`, `PUT /api/users/me/profile`, admin: `GET /api/users`, `GET\|PUT /api/users/:id`, `PATCH /api/users/:id/status` |
| Dashboard | `GET /api/dashboard/stats`, `GET /api/dashboard/activity`, `GET /api/dashboard/charts?days=7..90` |

`:id` for incidents accepts a Mongo id or `INC-0001`.

## Prerequisites
- Node.js >= 20 and npm.
- A MongoDB database: Atlas (free tier) or the zero-setup in-memory mode below.
- Google Chrome only if you run the end-to-end suite.

## Local setup
```bash
git clone <your-repo-url> CloudDesk && cd CloudDesk
npm run install:all                      # root, server and client dependencies
cp server/.env.example server/.env       # then edit server/.env (never commit it)
npm run seed:admin                       # create the first admin (see below)
npm run dev                              # API on :5000, client on :5173
```
Open http://localhost:5173. Just want to try it without a database? Skip to "Running" and use `npm run dev:memory`.

## Environment variables (`server/.env`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | API port (default 5000) |
| `MONGODB_URI` | yes (the API starts without it but every route returns 503; production refuses to start) | MongoDB connection string including the database name |
| `JWT_SECRET` | yes in production | >= 32 random characters in production; generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | no | Token and cookie lifetime (default `7d`; forms like `12h`, `30m`) |
| `CLIENT_URL` | no | Exact frontend origin for CORS (default `http://localhost:5173`) |
| `TRUST_PROXY` | no | Number of proxy hops (usually `1` behind a host such as Render); unset = off |
| `RATE_LIMIT_MAX` | no | General per-IP requests per 15 min (default 1000) |
| `ADMIN_NAME` | no | Seed admin name (default `CloudDesk Admin`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | for `seed:admin` | Seed admin credentials; password min 8 chars |
| `NODE_ENV` | no | `production` enables Secure cookies, strict env checks and combined logs |

`client/.env.example` has an optional `VITE_API_URL`; the client currently calls `/api` through the Vite proxy.

## MongoDB Atlas setup
1. Create a free M0 cluster at https://www.mongodb.com/atlas.
2. Database Access: add a database user with a strong password.
3. Network Access: add your current IP to the allowlist (for a hosted API, the host's egress IPs).
4. Connect -> Drivers: copy the `mongodb+srv://...` string and insert the database name (e.g. `clouddesk`) before the `?`.
5. Paste it as `MONGODB_URI` in `server/.env`. URL-encode special characters in the password (`@` -> `%40`, `#` -> `%23`, `/` -> `%2F`).
6. Never commit `server/.env`; it is git-ignored.

## Seed the admin
Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optionally `ADMIN_NAME`) in `server/.env`, then `npm run seed:admin`. It is idempotent: if the email already exists it changes nothing, never overwrites a password and never promotes an existing non-admin (it exits with an error in that case). No HTTP endpoint creates admins.

## Running
- `npm run dev`: API (nodemon) and client together.
- `npm run dev:memory`: starts the real API against a throwaway in-memory single-node MongoDB replica set plus the client, no Atlas needed. It seeds `admin@clouddesk.local` and prints a random admin password for that run only. Limits: all data is lost when you stop it; first run downloads a MongoDB binary; transactions work as on Atlas.
- `npm run dev:server` / `npm run dev:client` run each half alone; `npm start` runs the API with plain node.

## Running tests
```bash
npm test               # server tests, then client tests
npm run test:server    # Jest
npm run test:client    # Vitest
npm run lint           # client lint (oxlint)
```
Server tests run with `node --experimental-vm-modules ... --runInBand` because this Jest setup needs Node's VM modules support, and `--runInBand` runs suites serially to avoid parallel mongod processes. They use a real `mongod` pinned to 7.0.14, downloaded once (about 590MB) and cached on first run, so the first run is slow and needs internet. Suites cover models, auth, sessions, permissions, validation/injection, rate limiting, DB-down behavior, dashboard and activity reliability. At the last full run: server 19 suites / 250 tests passed; client 9 files / 68 tests passed; browser journeys (`npm run e2e`, needs Chrome) 7/7 passed. Re-run the commands for current numbers.
End-to-end browser journeys live in `e2e/` and run with `npm run e2e` (needs Google Chrome installed; `npm run e2e:screenshots` also regenerates `docs/screenshots`).

## Building the frontend
`npm run build` outputs static files to `client/dist`.

## Production notes
- Set `NODE_ENV=production`, a strong `JWT_SECRET`, a real `MONGODB_URI`, `CLIENT_URL`, and `TRUST_PROXY=1` behind a single proxy hop.
- The cookie is `SameSite=Lax` and `Secure`: the client and API must share a site (same registrable domain) or be served from one origin through a reverse proxy. Cross-site hosting (e.g. a `*.vercel.app` frontend calling an API on `*.onrender.com`) will not send the cookie.
- The static build calls relative `/api`, so the host serving it must proxy `/api` to the Express API (the Vite proxy only exists in dev).
- The API does not serve the client build.

## Screenshots
![Login](docs/screenshots/01-login.png)
![Dashboard](docs/screenshots/02-dashboard.png)
![Incident list](docs/screenshots/03-incidents.png)
![Incident details with comments and activity](docs/screenshots/04-incident-details.png)
![Create incident](docs/screenshots/05-create-incident.png)
![My assignments](docs/screenshots/06-my-assignments.png)
![User management (admin)](docs/screenshots/07-users.png)
![Settings](docs/screenshots/08-settings.png)

## Activity history reliability
Each incident create/update and comment writes audit records. On a replica set (Atlas, `dev:memory`), `runInTransaction` wraps the change and its activity records in one MongoDB transaction: all commit or none do. On a standalone mongod (plain local install) transactions are unavailable, so the primary write happens first and, if an audit write fails, a best-effort compensation reverses it and the request returns 500, never a silent success. A compensation can itself fail, so there the guarantee is weaker. Details in [docs/architecture.md](docs/architecture.md).

## Known limitations
- Atlas connectivity has not been verified by the author's automated tooling (tests use an in-memory MongoDB); verify against your own cluster.
- Incident numbers can have gaps (the counter is intentionally outside the transaction).
- Logout signs the user out of every device (single `tokenVersion` counter).
- On a standalone MongoDB the incident delete cascade is not atomic and audit writes are best-effort; use a replica set/Atlas.
- No email, password reset or email verification.
- No real-time updates; pages refetch on navigation/action.
- Cross-site cookie deployment is unsupported without a proxy (see production notes).
- Dashboard totals and distribution charts are global (all incidents); trend windows are limited to 7, 14, 30 or 90 days (UTC).
- Re-resolving a reopened incident with only `status` can keep the old resolution details (they are not required again).
- Pagination accepts JS-style numerics such as `0x10`, `1e2`, `+12` (still clamped to the 1-100 bounds).
- No CSRF token; relies on SameSite=Lax, JSON-only requests and a single CORS origin.

## Future improvements
Password reset by email, per-device sessions, notifications and WebSockets, attachments, SLA timers, CSRF tokens, cursor pagination, CI pipeline, container setup.

## AI development experience: Code0
The full, dated record (prompt, what Code0 produced, how I verified it, outcome) is in [docs/code0-development-log.md](docs/code0-development-log.md).

I used the Code0 VS Code extension for four tasks. In each case I checked the output myself against the code and the test suite.

1. **Understanding auth:** asked Code0 to explain the login, cookie and `tokenVersion` revocation flow. I confirmed each claim in `authMiddleware.js`, `authController.js` and `authRoutes.js`. No code change.
2. **Testing:** asked it to find an uncovered permission edge case and write a test. It added one test in `server/tests/incidents.test.js` (an assigned engineer repeating their own assignee is a no-op). I ran the full suite: 250 tests pass.
3. **Validation review:** asked it to look for missing validation. It found stale resolution details surviving a re-resolve and loose numeric coercion in pagination (`0x10`, `1e2`). I reproduced the coercion in Node and listed both under Known limitations.
4. **Debugging:** I disabled the resolution-details check in the Incident model hook on purpose and gave Code0 the failing tests. It found the cause and restored the check. The full suite passed again and the file matches the original.

The full record (prompt, what Code0 produced, how I verified it, outcome) is in [docs/code0-development-log.md](docs/code0-development-log.md).

## Demo
Screenshots are above. Step-by-step demo script: [docs/demo-walkthrough.md](docs/demo-walkthrough.md). Fastest way to try it with no database: `npm run dev:memory`.

## License and credits
Educational assessment project; no license granted. Built with open-source libraries listed in the `package.json` files.
