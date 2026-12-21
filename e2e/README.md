# CloudDesk end-to-end tests

Browser journeys against the **real stack**: the real Express API, a real (in-memory, single-node replica set)
MongoDB and the Vite client, driven by headless Google Chrome over the DevTools protocol. No Playwright/Puppeteer
and no extra npm dependencies - only Node built-ins (global `fetch`/`WebSocket`, `child_process`).

## Prerequisites
- Node 22+ (Node 24 recommended) and `npm run install:all` done once.
- Google Chrome. Default path `C:\Program Files\Google\Chrome\Application\chrome.exe`; override with `CHROME_PATH`.
- Ports 5000 (API), 5173 (Vite) and 9333 (Chrome debugging; override with `E2E_CHROME_PORT`) must be free.
- Windows (process cleanup uses `taskkill`).

## Run
```
npm run e2e                      # all journeys  (node e2e/run.js)
node e2e/run.js --only=admin     # one journey: auth-engineer, admin, engineer-resolve, list-users, settings-dashboard, mobile
node e2e/run.js --screenshots    # also seed demo data and refresh docs/screenshots/*.png
```
The runner starts and stops everything itself, prints a checklist per journey and a PASS/FAIL summary, and exits non-zero
on any failure. Everything it started (API, mongod, Vite, Chrome) is killed on exit, including on Ctrl+C.

## Safety
- The database is an **in-memory MongoDB** (`server/scripts/devMemory.js`); it never touches Atlas or any `.env` URI.
- The admin password is random per run and is never printed or screenshotted.
- The API runs with `NODE_ENV=test`, which disables the rate limiters so journeys can log in repeatedly from one IP.
- Screenshots use invented people and `@example.com` addresses; they are taken before any journey so only demo data is visible.
