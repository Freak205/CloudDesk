# CloudDesk Architecture

## Overview
A React single-page app talks to an Express REST API over JSON. The API persists to MongoDB through Mongoose.
In development Vite proxies `/api` to the API (`localhost:5000`), so the browser sees one origin and the auth cookie is first-party.

```
Browser (React 19 SPA, Vite, Tailwind 4)
   |  axios, baseURL "/api", withCredentials
   v
Vite dev proxy  /api -> http://localhost:5000
   v
Express 5 API  -- routes -> controllers -> services -> Mongoose models --> MongoDB (Atlas / replica set)
```

## Request lifecycle (server/src/app.js)
In order for every request:
1. `trust proxy` (only if `TRUST_PROXY` is set) so rate limiting sees real client IPs.
2. `helmet()` security headers.
3. `cors({ origin: CLIENT_URL, credentials: true })`: a single exact origin.
4. `express.json` / `urlencoded`, both limited to 10kb; `cookie-parser`.
5. `morgan` request logging (disabled when `NODE_ENV=test`).
6. General rate limiter (default 1000 per 15 min per IP, `RATE_LIMIT_MAX`), JSON 429.
7. `GET /api/health` (works while the DB is down; reports 200 or 503).
8. `requireDb` on `/api/auth|incidents|users|dashboard`: immediate 503 if Mongoose is not connected (avoids 10s command buffering).
9. Per-router middleware: `authLimiter` / `profileLimiter` where applicable, `protect` (auth), `requireAdmin`, then `validate({params,query,body})`.
10. Controller (thin) -> service (business rules) -> model.
11. `notFound` -> `errorHandler`: maps ZodError, Mongoose validation/cast errors, duplicate key (409), JWT errors, malformed JSON and DB-unavailable errors to consistent `{success:false,message,details?}` bodies; masks unexpected 500 messages in production; adds `stack` only in development.

## Layering
- `routes/` wiring only. `validators/` Zod schemas (strict objects). `middleware/validationMiddleware` stores parsed input on `req.validated`; controllers never read raw `req.body/query/params`.
- `controllers/` translate HTTP to service calls. `services/` hold rules: incident permissions, assignment checks, last-admin protection, activity recording, dashboard aggregations, token/cookie handling, admin seeding.
- `models/` schemas, indexes, hooks (password hashing, incident number, priority rank, resolution rules).
- `utils/` `AppError`, `asyncHandler`, pagination, `runInTransaction`, shared enums in `constants.js`.

## Authentication flow
1. `POST /auth/login` validates credentials (bcrypt; dummy hash compare for unknown emails) and sets the `clouddesk_token` cookie: JWT `{sub, tv}`, HS256, httpOnly, SameSite=Lax, Secure in production.
2. Each protected request: verify JWT -> `User.findById(sub)` -> reject if missing, inactive, or `tv !== user.tokenVersion` -> attach `req.user`. Role and active status come from the DB every time, so demotion/deactivation take effect immediately.
3. Revocation: logout, password change, admin role change and admin deactivation increment `tokenVersion`. Logout therefore signs the user out everywhere. Password change re-issues a cookie for the current session.
4. Frontend: `AuthContext` calls `/auth/me` on load; the axios interceptor clears local user state on a 401 from a non-auth call or a 403 "deactivated" response; route guards (`ProtectedRoute`, `PublicOnlyRoute`, `AdminRoute`) gate pages. The server remains the authority; client checks are UX only.

## Activity and transaction flow
Every incident create/update and every comment writes `Activity` records (the audit trail). `runInTransaction(fn)`:
- Replica set / sharded (Atlas, `dev:memory`): `session.withTransaction`; the incident/comment write and all its activities commit or abort together. The callback can be re-run by the driver, so it re-reads its state each attempt.
- Standalone mongod: no transactions. The primary write happens first, then activities; on failure registered compensations run in reverse (delete the created incident/comment, or restore the incident snapshot) and the request fails with 500. Compensations can themselves fail, so this is best effort, not atomic.
- Delete cascade (comments, activities, incident) is atomic on a replica set, ordered but non-atomic on standalone.
- Support is detected once per connection with a `hello` command.
- The `INC-0001` counter (`Counter` doc incremented with `$inc`) is deliberately outside the transaction so concurrent creates do not serialize/abort; failed creates leave number gaps.

## Data flow example: engineer resolves an incident
```
PUT /api/incidents/INC-0007 {status:"Resolved", resolutionDetails:"..."}
  -> protect (cookie -> DB user, tokenVersion check)
  -> validate (strictObject)
  -> incidentController.update -> incidentService.updateIncident
       runInTransaction:
         load incident -> permission (admin, or assignedTo === me)
         apply fields -> model pre-validate (resolutionDetails required, resolvedAt set)
         save -> recordActivities([incident_resolved]) (same session)
  -> reload populated -> 200 { incident }
```

## Frontend structure (client/src)
- `main.jsx`/`App.jsx`: providers (`ToastProvider`, `AuthProvider`), `React.lazy` routes with `Suspense`.
- `pages/`: Login, Register, Dashboard, IncidentList, CreateIncident, IncidentDetails, EditIncident, MyAssignments, UserManagement (admin), Settings, Forbidden, NotFound.
- `components/`: `layout/` (AppShell, Sidebar, Header), `ui/` (Button, Card, Table, Badge, Pagination, ConfirmDialog, Field, states), `incidents/` (browser, filters, table, form, actions, comments, activity timeline), `dashboard/Charts` (Recharts).
- `api/`: one axios instance (`axiosClient`) plus per-resource modules. `hooks/`: `useFetch`, `useDebounce`, `useAuth`, `useToast`. `utils/permissions.js` (`isAdmin`, `canEditIncident`) mirrors server rules for showing/hiding controls.
- Tests: Vitest + Testing Library (jsdom) in `client/src/test`.
