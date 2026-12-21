# Code0 Development Log

Record of tasks I did with the Frigga Code0 VS Code extension (v2.3.5) on this repository. Each entry lists the prompt, what Code0 produced, what I checked myself, and what ended up in the project. Nothing from other tools is logged here.

Test counts: 249 server tests before these sessions, 250 after Entry 2 added one test, and 252 after the follow-up validation fixes described under Entry 3 (those fixes and their tests were not written by Code0).

**Note on dates:** the session dates below are the day the entries were written up (2026-12-21); Code0 does not stamp them, so treat them as approximate rather than verified timestamps.

---

## Entry 1: Understanding the auth and session flow

- **Date:** 2026-12-21
- **Task:** Re-explain how login, cookies and session revocation work end to end.
- **What I asked Code0 to do:** "Explain how authentication and session revocation work in this repo. Walk me through the login request from the React client to the server, including the cookie, the tokenVersion check and what happens on logout. Reference the actual files."
- **What Code0 produced:** A walkthrough: an httpOnly, SameSite=Lax cookie (Secure in production) whose max-age matches the JWT expiry; `User.js` strips `password` and `tokenVersion` when serializing; `authMiddleware.js` verifies the JWT, loads the user from MongoDB, rejects missing or deactivated users, and compares the token's `tv` to `User.tokenVersion` (missing counts as 0), returning 401 on mismatch. It also noted that logout is public (no `protect`), clears the cookie, and, only if the token is valid and current, atomically increments `tokenVersion`, which revokes every session of that user.
- **How I reviewed or tested the result:** I opened the files it named and confirmed the claims: the `tv` vs `tokenVersion` comparison in `authMiddleware.js`, the `$inc` on `tokenVersion` in `authController.js`, and that `authRoutes.js` applies `protect` to `/me` but not to logout.
- **Outcome:** No code change. It gave me an accurate mental model and confirmed the "logout signs out all devices" limitation already listed in the README.

---

## Entry 2: Adding a permissions test

- **Date:** 2026-12-21
- **Task:** Cover an untested edge case in incident update permissions.
- **What I asked Code0 to do:** Find an uncovered edge case in the incident permission tests and write a test for it in the existing style.
- **What Code0 generated or changed:** One new test in `server/tests/incidents.test.js`: an assigned engineer can send their own unchanged `assignedTo` in an update (a no-op), while other reassignment changes stay forbidden. It checks a 200 status, the updated title, the unchanged assignee, and that exactly one `assignment_changed` activity exists (the one from the original assignment, so the no-op adds none).
- **How I reviewed or tested the result:** I read the diff and ran the full server suite at the time: 19 suites, 250 tests, all passing (249 before). The change touches only the test file.
- **Outcome:** Kept as written.

---

## Entry 3: Reviewing validation for gaps

- **Date:** 2026-12-21
- **Task:** Look for inputs that could cause a 500 or slip past validation.
- **What I asked Code0 to do:** Review the Zod validators and the incident controller for inputs that produce a 500 instead of a clean 400 or have missing validation, listing concrete cases only.
- **What Code0 generated or changed:** No code changes; a review with three findings:
  1. Reopening a Resolved/Closed incident and re-resolving it with only `{ "status": "Resolved" }` passes, because the old resolution details remain on the document (`incidentValidators.js`, `Incident.js`).
  2. Pagination accepts non-decimal numbers such as `?page=0x10`, `?limit=1e2` and `?page=+12`, because `z.coerce.number()` uses JavaScript coercion (`pagination.js`).
  3. No input-only 500 cases found; malformed types, enums, lengths, ids and unknown fields are all rejected with 400 before the controller runs.
- **How I reviewed or tested the result:** I ran `z.coerce.number().int().min(1)` in Node: `"0x10"` returned 16, `"1e2"` returned 100 and `"+12"` returned 12, while `"abc"` was rejected. That confirms finding 2. I read the update schema, where `resolutionDetails` is optional, which matches finding 1. Finding 2 is harmless, since values stay within the 1-100 bounds. I judged finding 1 a business-rule gap rather than a security issue.
- **Outcome:** Both findings were accepted as real and later fixed, outside Code0: the server now requires resolution details written in the request when an incident moves from an open state to Resolved/Closed (the client no longer pre-fills old details after a reopen), and pagination parses `page`/`limit` as strict positive decimal integers. Regression tests were added in `server/tests/incidents.test.js`.

---

## Entry 4: Debugging a broken model hook

- **Date:** 2026-12-21
- **Task:** Find and fix a regression I introduced on purpose.
- **What I asked Code0 to do:** I disabled the resolution-details check in the Incident model's `pre('validate')` hook, then gave Code0 the failing test output and asked it to find the cause and fix it.
- **What Code0 generated or changed:** It identified that the hook was skipping `resolutionDetails` validation, which let Resolved/Closed incidents be created without resolution text. It restored the `invalidate()` check so blank details reject closed incidents.
- **How I reviewed or tested the result:** The focused model suite passed (14 tests). I then ran the whole server suite at the time: 19 suites, 250 tests, all passing. `git diff` shows `server/src/models/Incident.js` identical to the committed version, so nothing from the experiment remains.
- **Outcome:** The fix reverted my deliberate change exactly. No functional difference from the original code.
