# Egyptian Russian University — architecture and scope

## Architecture
Plain Node and vanilla JavaScript modules, one PostgreSQL database, no build step for the site.

| Part | Files |
|---|---|
| Rules and permissions, shared by server and preview | `public/core.js` |
| Server: accounts, the admin, sessions, limits, sheets, password mail, reminders | `server.js`, `api/index.js` |
| Screens | `public/app.js`, `public/views/` |
| The course sheet (Excel, Google, on screen) and the PDF of marks | `public/workbook.js`, `public/xlsx.js`, `public/sheets.js`, `public/pdf.js` |
| Opening and looks | `public/intro.js`, `public/scene.js`, `public/theme.js`, `public/brand.js` |
| Google side: sheets, mail, the five-minute clock | `google/bridge.gs` |
| Single-file preview with trial data | `preview/`, `build-demo.mjs` |

Decision D-19: keep this stack; it is tested, small and fast on phones.

## Scope
Only what README.md lists (decision D-21). Anything else waits for the owner to ask.

## Before real student data
Written university approval, real database tables instead of one JSON row, backups, monitoring and a
security review.

## Needed from outside
- `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SHEETS_URL` and `SHEETS_KEY` in Vercel.
- The Apps Script, deployed once from a Google account kept for the site.
