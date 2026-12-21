# CloudDesk API Contract

Verified against the controllers, validators and services in `server/src`. Base path `/api`. JSON only.
Auth is an httpOnly cookie `clouddesk_token` (HS256 JWT with claims `sub` = user id and `tv` = session version).
The frontend uses axios with `withCredentials: true` through the Vite `/api` proxy and never stores tokens in JS-accessible storage.

## Conventions
- Success: HTTP 2xx with the documented JSON body (no generic envelope).
- Request bodies are limited to 10kb. Unknown body keys are rejected with 400 on every endpoint that uses a strict schema
  (register, all incident and comment bodies, user update/status/profile, incident list query).
- Error shape (every error, including 404, 429, 503 and 500):
  `{ "success": false, "message": string, "details"?: [{ "path": string, "message": string }] }`
  - 400 validation, malformed JSON (`Malformed JSON body`), malformed id, business-rule violation
  - 401 no/invalid/expired session, revoked session, wrong credentials
  - 403 forbidden role/ownership, or deactivated account
  - 404 not found (unknown route: `Not Found - <url>`)
  - 409 conflict (duplicate email, last-admin protection, self-deactivation)
  - 429 rate limit (JSON, never HTML)
  - 503 database unavailable
  - 500 unexpected; in production unexpected (non-operational) errors are masked as `Internal Server Error`; a failed audit write returns 500 `The change could not be fully recorded. Please verify and retry.`
- Ids are Mongo ObjectId strings; dates are ISO strings.
- Pagination query: `page` (>=1, default 1), `limit` (1-100). Default `limit` is 10 for incidents and users, 50 for comments and per-incident activity.
  Response: `pagination: { page, limit, total, pages }`.
- Enums (`server/src/utils/constants.js`): roles `admin | engineer`; priority `Low|Medium|High|Critical`;
  status `Open|In Progress|Resolved|Closed`; category `Infrastructure|Networking|Database|Application|Security|Other`.

## Rate limits (per IP, 15-minute window; skipped when NODE_ENV=test)
- General: 1000 requests (env `RATE_LIMIT_MAX`) on all routes.
- `POST /auth/register` and `POST /auth/login`: 20 per window, counted together (one shared limiter).
- `PUT /users/me/profile`: 10.
- Exceeded: `429 { success:false, message }`; standard `RateLimit-*` headers are sent.

## Shapes
```
User      { _id, name, email, role, isActive, createdAt, updatedAt }   // never password or tokenVersion
UserRef   { _id, name, email, role }                                   // populated references
Incident  { _id, incidentId:"INC-0001", title, description, priority, status, category,
            reportedBy: UserRef, assignedTo: UserRef|null, resolutionDetails, resolvedAt|null,
            createdAt, updatedAt }                                     // priorityRank is internal (select:false)
Comment   { _id, incident, author: UserRef, content, createdAt, updatedAt }
Activity  { _id, incident: id | {_id, incidentId, title}, performedBy: UserRef, action, description,
            previousValue, newValue, createdAt }
```
Activity `action`: incident_created | incident_updated | status_changed | priority_changed | assignment_changed |
comment_added | incident_resolved. Moving to `Resolved` records `incident_resolved`; any other status change (including Closed) records `status_changed`.

## Health
`GET /api/health` (no auth, not behind the DB check): 200 `{status:'ok',database:'connected'}` or
503 `{status:'degraded',database:'disconnected'}`.
While MongoDB is not connected, every route under `/api/auth`, `/api/incidents`, `/api/users`, `/api/dashboard` answers immediately
`503 { success:false, message:'Database is unavailable. Please try again shortly.' }`. Unknown paths still 404.

## Auth
| Method/Path | Auth | Body | Success |
|---|---|---|---|
| POST /auth/register | public | `{name(2-80),email,password(8-128)}` strict | 201 `{ user }` + cookie. Role is always `engineer`; a `role` key (or any unknown key) is rejected with 400. 409 duplicate email |
| POST /auth/login | public | `{email,password}` | 200 `{ user }` + cookie. 401 `Invalid email or password` (same for unknown email and wrong password; a dummy bcrypt compare equalizes timing). 403 `Your account has been deactivated` (checked after the password) |
| POST /auth/logout | none required | - | Always 200 `{ message:'Logged out' }` and clears the cookie, even with no/invalid/expired cookie. If the cookie holds a valid token, the user's `tokenVersion` is incremented, which revokes ALL of that user's sessions (all devices) |
| GET /auth/me | cookie | - | 200 `{ user }` (read fresh from DB) |

Cookie: `httpOnly`, `SameSite=Lax`, `Secure` only when `NODE_ENV=production`, `path=/`, max-age = `JWT_EXPIRES_IN` (default 7d).

Authentication middleware (every protected route) verifies the JWT, loads the user from MongoDB, then:
401 `Authentication required` (no cookie), 401 `Invalid authentication token`, 401 `Session expired. Please log in again.`,
401 `Account no longer exists`, 403 `Your account has been deactivated`, 401 `Session is no longer valid. Please log in again.` (token `tv` differs from the DB `tokenVersion`).
Role and active state always come from the database, never from the token.
Sessions are revoked (tokenVersion bump) by: logout, password change, admin role change, admin deactivation.

## Incidents (all require auth)
`:id` is a Mongo `_id` or the public code `INC-0001` (case-insensitive, 4+ digits); anything else is 400 `Invalid incident id`.

| Method/Path | Who | Notes |
|---|---|---|
| GET /incidents | any | Strict query: `page,limit,search(<=100),status,priority,category,assignedTo(<userId>\|me\|unassigned),sort(createdAt\|updatedAt\|priority),order(asc\|desc)`; defaults `sort=createdAt order=desc`. `sort=priority` orders by internal severity rank (then newest). `search` is a case-insensitive, regex-escaped match on title, description or incidentId. 200 `{ incidents:[Incident], pagination }`. Unknown or bracket-style keys (e.g. `status[$ne]`) are 400 |
| POST /incidents | any | Strict body `{title(3-150),description(10-5000),category,priority?,assignedTo?}`. `reportedBy` = current user, status Open. Sending `assignedTo` (id or null) as a non-admin is 403 `Only admins can assign incidents`. Assignee must exist (404) and be active (400). 201 `{ incident }`. Records `incident_created` (+ `assignment_changed` if assigned) |
| GET /incidents/:id | any | 200 `{ incident }` |
| PUT /incidents/:id | admin: any incident; engineer: only if currently `assignedTo` = self (else 403 `You can only update incidents assigned to you`) | Strict body, any subset of `{title,description,category,priority,status,resolutionDetails(<=2000),assignedTo}`. Changing the assignee is admin-only (403 `Only admins can change the assignee`), target must exist and be active, `null` unassigns. Status `Resolved`/`Closed` requires non-empty `resolutionDetails` (400 with details); `resolvedAt` is set then and cleared on reopen. 200 `{ incident }`. Activities are recorded only for real changes: `priority_changed`, `status_changed`/`incident_resolved`, `assignment_changed`, `incident_updated` (title/description/category/resolutionDetails) |
| DELETE /incidents/:id | admin | 200 `{ message:'Incident deleted' }`; also deletes the incident's comments and activities |
| GET /incidents/:id/comments | any | Pagination (default limit 50), oldest first. 200 `{ comments, pagination }` |
| POST /incidents/:id/comments | any | Strict `{content(1-2000, trimmed)}`. 201 `{ comment }` (author populated). Records `comment_added`. Any authenticated user can comment on any incident |
| GET /incidents/:id/activity | any | Pagination (default limit 50), newest first. 200 `{ activities, pagination }` (`performedBy` populated) |

## Users
`:id` must be an ObjectId (else 400).

| Method/Path | Who | Notes |
|---|---|---|
| GET /users/assignable | any authed | Active users only, sorted by name: 200 `{ users:[UserRef] }` (admins and engineers) |
| GET /users | admin | Query `page,limit,search(name/email, escaped),role,isActive('true'\|'false')`. 200 `{ users:[User], pagination }` |
| GET /users/:id | admin | 200 `{ user }`; 404 if missing |
| PUT /users/:id | admin | Strict body, non-empty subset of `{name,email,role}`. 409 `Cannot demote the last active admin`; 409 duplicate email. A role change bumps `tokenVersion` (ends that user's sessions). 200 `{ user }` |
| PATCH /users/:id/status | admin | Strict `{isActive:boolean}`. 409 `You cannot deactivate your own account`; 409 `Cannot deactivate the last active admin`. Deactivating bumps `tokenVersion`. 200 `{ user }` |
| PUT /users/me/profile | any authed (rate limited 10/15min) | Strict, non-empty subset of `{name, currentPassword, newPassword(8-200)}`; `currentPassword` and `newPassword` must be sent together; no role/email changes. Wrong current password is 400 `Current password is incorrect`. A password change bumps `tokenVersion` (revokes every session) and the response sets a fresh cookie so the current session stays signed in. 200 `{ user }` |

## Dashboard (any authed; figures cover all incidents, not just the caller's)
- GET /dashboard/stats -> `{ stats: { total, open, inProgress, resolved, closed, critical, unassigned } }`
  (`unassigned` = no assignee and status Open/In Progress; `critical` = priority Critical and status not Resolved/Closed).
- GET /dashboard/activity?limit=10 (1-50) -> `{ activities:[Activity] }` latest first; `incident` populated as `{_id, incidentId, title}`.
- GET /dashboard/charts?days=14 (integer 7-90; the UI offers 7, 14, 30, 90) ->
  `{ byPriority:[{name,value}], byStatus:[{name,value}], creationTrend:[{date:"YYYY-MM-DD",count}], resolutionTrend:[{date,count}] }`.
  `byPriority`/`byStatus` cover all incidents (all-time) with every enum value present; trend arrays contain every day of the window
  (zero-filled, UTC days, ending today); resolution uses `resolvedAt`.
