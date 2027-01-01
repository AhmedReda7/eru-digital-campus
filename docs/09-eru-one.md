# Egyptian Russian University — architecture and scope

## Architecture
Plain Node and vanilla JavaScript modules, one PostgreSQL database, no build step for the site.

| Part | Files |
|---|---|
| Rules and permissions, shared by server and preview | `public/core.js` |
| Server: accounts, the admin, sessions, limits, reminders | `server.js`, `api/index.js` |
| The clock: one delayed message that wakes the site for the next reminder | `api/clock.js`, `api/_site.js`, `vercel.json` |
| Screens | `public/app.js`, `public/views/` |
| The course's Excel file and the PDF of marks | `public/workbook.js`, `public/xlsx.js`, `public/pdf.js`, `public/files.js` |
| The timetable of a course, and timetables as files | `public/views/times.js`, `public/timetable.js`, `public/pdf.js` |
| Motivational lines, and the ones someone saved | `public/quote.js`, `public/views/kept.js` |
| The three looks | `public/style.css`, `public/looks.css`, `public/theme.js`, `public/views/looks.js` |
| What a tablet and a computer do differently | `public/wide.css` |
| The opening | `public/intro.js`, `public/scene.js`, `public/brand.js` |
| What is said, to a man or a woman, by name | `public/i18n.js`, `public/tips.js` |
| The link into a course | `public/join.js` |
| The ways to reach someone | `public/contact.js` |
| Choosing a picture; keeping, checking and showing it | `public/photo.js`; `server.js` (table `app_pictures`, or `data/pictures/` on one machine) |
| What a new account is asked once | `public/views/first.js` |
| Single-file preview with trial data | `preview/`, `build-demo.mjs` |

Decision D-19: keep this stack; it is tested, small and fast on phones.

## Scope
Only what README.md lists (decision D-21). Anything else waits for the owner to ask.

## Before real student data
Written university approval, real database tables instead of one JSON row, backups, monitoring and a
security review.

## Needed from outside
- `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in Vercel. Nothing else.
