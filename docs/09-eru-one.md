# Egyptian Russian University — architecture and scope

## Architecture
Plain Node and vanilla JavaScript modules, and one PostgreSQL database. The site is packed into a few files when it is deployed; on a computer it runs as it is written.

| Part | Files |
|---|---|
| Rules and permissions, shared by server and preview | `public/core.js` |
| Server: accounts, the admin, sessions, limits, reminders | `server.js`, `api/index.js` |
| Storage: the state in memory, and the small changes in the database | `store.js`, `db/schema.sql` |
| How the hosted site gets to its database | `api/_site.js`, `db/door.ts`, `db/supabase.sql` |
| Packing the site | `build-site.mjs`, `public/assets.js` |
| The clock: one delayed message that wakes the site for the next reminder | `api/clock.js`, `api/_site.js`, `vercel.json` |
| Screens | `public/app.js`, `public/views/` |
| The course's Excel file and the PDF of marks | `public/workbook.js`, `public/xlsx.js`, `public/pdf.js`, `public/files.js` |
| Names and marks out of a file: reading it, finding out what it means, and the review before anything is saved | `public/tables.js`, `public/roster.js`, `public/views/upload.js`, `saveMarks` in `public/core.js` |
| The link that installs the site as an app | `public/getapp.js`, `public/manifest.webmanifest` |
| A QR code for every student: all in one PDF, or one as a picture | `public/codes.js`, `public/pdf.js` (`codesPdf`), `courseToken` and `codes` in `public/core.js` |
| The table in which a doctor goes over the marks | `public/views/marks.js` |
| The timetable of a course, and timetables as files | `public/views/times.js`, `public/timetable.js`, `public/pdf.js` |
| Motivational lines, and the ones someone saved | `public/quote.js`, `public/views/kept.js` |
| The three looks | `public/style.css`, `public/looks.css`, `public/theme.js`, `public/views/looks.js` |
| What a tablet and a computer do differently | `public/wide.css` |
| The opening | `public/intro.js`, `public/scene.js`, `public/brand.js` |
| What is said, to a man or a woman or a doctor, by name | `public/i18n.js`, `public/tips.js` |
| The link into a course | `public/join.js` |
| The ways to reach someone | `public/contact.js` |
| Choosing a picture; keeping, checking and showing it | `public/photo.js`; `server.js`; kept beside the state (table `pictures`, or `data/pictures/` on one machine) |
| What a new account is asked once | `public/views/first.js` |
| Single-file preview, which starts empty | `preview/`, `build-demo.mjs` |

Decision D-19: keep this stack; it is tested, small and fast on phones.

## Scope
Only what README.md lists (decision D-21). Anything else waits for the owner to ask.

## Before real student data
Written university approval. Done since: storage in small parts, daily copies, a role that reaches no table.
Still to do: a copy of the data outside the database, and a security review by someone else.

## Needed from outside
Nothing in Vercel. The admin opens the link that `select campus.admin_link();` gives.
