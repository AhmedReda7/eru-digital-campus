# ERU ONE — architecture and roadmap

## Architecture
Plain Node and vanilla JavaScript modules, one PostgreSQL database, no build step for the site.
`public/core.js` holds all rules and permissions and runs on the server and in the preview.
`public/views/` has one file per area. Decision D-19: keep this stack instead of rewriting in
Next.js: the existing code is tested, small and fast on phones. Revisit when the data moves from
one JSON row to tables (needed before wider use).

## Roadmap
| # | Milestone | State |
|---|---|---|
| 1 | Identity, roles, attendance, grades, Excel, PDF, calendar, dashboards | built, tested locally |
| 2 | Campus map: verified places, search, walking routes, floor/room directions | next |
| 3 | Course discussions, Q&A and messaging, with moderation and reporting | planned |
| 4 | Web push and email reminders | planned |
| 5 | AI assistant limited to what the signed-in user may see | planned |
| 6 | Real tables, backups, monitoring, security review before real student data | required before launch |

## Not built yet
Route navigation inside the app (directions open OpenStreetMap), indoor maps, menus, messaging,
AI, push or email, LMS/SIS integration (no authorised API known), student clubs, lost and found,
question bank, TA onboarding mode, attendance import from a file.

## Needed from outside
- Database and `SETUP_KEY` in Vercel.
- Written university approval before any real student data.
- Verified places (rooms, cafeterias, menus) from people on campus.
- IT: whether LMS (Moodle) web services or a SIS export can be authorised.
