# Notes for people who work on Cadence

The [README](../README.md) is for everyone. This page is for people who run, build or publish Cadence.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the site for development |
| `npm test` | Runs the unit tests |
| `npm run typecheck` | Checks the types |
| `npm run build` | Builds the site for release |

**Your own database:** make a [Supabase](https://supabase.com) project, run the files in `supabase/migrations` in order, then the numbered files in `supabase/seed`. Put the project's address and publishable key in `apps/web/.env.local`.

**Windows app:** with [Rust](https://rustup.rs) and the Tauri command line tool (`cargo install tauri-cli`), run `cargo tauri build` in `apps/desktop/src-tauri`.

**Android app:** with JDK 17, the Android SDK and Gradle 8, run `gradle assembleRelease` in `apps/android`. It is signed with the key in your home folder, `.android/debug.keystore`. An update must be signed with the same key as the version before it, or phones refuse it. Keep a private copy of that file, and never put it in this repository.

## Settings

Every setting is optional. For a local copy, put them in `apps/web/.env.local`. For the live site, type them in Vercel under **Settings, Environment Variables**, then redeploy. [`.env.example`](../.env.example) lists them all with notes.

| Name | Turns on |
|---|---|
| `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | Booking emails to guests. Use an [app password](https://myaccount.google.com/apppasswords), not your normal one |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your own database instead of the live one |
| `GEMINI_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY` | More questions a day in Ask. One is enough |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | Your own AI server, such as FreeLLM. The live site needs an `https` address |
| `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` | More web searches a day |
| `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` | The daily background job. The second one opens the whole database, so keep it only in Vercel |

> [!CAUTION]
> Never put real values in `.env.example` or any other file that goes to GitHub. A test fails if you do.

## Put it online

The live site is the Vercel project **web-mrud**, and its root folder is `apps/web`. Every push to `main` puts a new version online within a few minutes.

**A new app version:** put the new files in `apps/web/public/files`, change the version, sizes and checksums in `apps/web/src/lib/releases.ts`, and push. A test fails if a file and its details do not match.

For sign-up and password emails, set these in Supabase:

1. **Authentication, URL Configuration:** the site address, with `/auth` as an allowed redirect.
2. **Authentication, SMTP:** your own mail server. The built-in one only writes to members of your Supabase team.

To see whether everything is connected, open [`/api/v1/health`](https://web-mrud.vercel.app/api/v1/health). It reports the database, the AI, email and the past papers service.

## How the SRM connection works

1. The app opens `academia.srmist.edu.in` in a browser of its own. Nothing is added to the page and nothing typed there is read.
2. The app asks SRM for the timetable page. A signed out student gets SRM's login page with answer 200. A signed in student gets the page, or answer 403 when SRM has closed it, which happens between semesters. Closed pages are skipped and what was saved from them stays. Once SRM's login page is gone, the app covers SRM's site and asks again every 4 seconds. After about 40 seconds without an answer it goes back to Cadence and says why. The app then locks the session (Android Keystore, or Windows data protection), ties it to that Cadence account, and empties that browser.
3. The site asks the app for one page at a time, reads its tables in `packages/shared/src/portal-parser.ts`, and saves them with `POST /academia/import`. The session itself never leaves the app.
4. It runs after connecting, on **Sync now**, and by itself every 30 minutes while the app is open. Apps read at most 20 pages an hour, one a second.

The page names are in `apps/web/src/lib/srm-sync.ts`. If SRM renames a page, change them there; the apps need no update. Pages that cannot be read change nothing that was saved.

Do not add SRM's Student Portal. Its sign-in page forbids automated tools. Academia's `robots.txt` asks automated visitors to stay away, so nothing is read while the app is closed. Ask SRM for written permission before changing either.

**Practice pages:** a debug build of the Android app talks to `http://10.0.2.2:3008` instead of SRM. Add `-PrealSrm` for the real site.

## Addresses the server answers

All of these start with `/api/v1`.

| Address | Use |
|---|---|
| `GET /health` | Whether each part is connected |
| `GET /today`, `GET /calendar` | Day orders, holidays and the signed-in student's day |
| `GET /library`, `GET /library/file` | Search the study library and open a file |
| `GET /academics/catalog`, `/helper`, `/pyq` | Curriculum, study links and past papers |
| `POST /academia/import` | Save what was read from SRM pages |
| `GET, POST /availability` | Free times and weekly hours |
| `GET /public/booking/{name}`, `POST /public/book` | What a guest sees, and booking a time |
| `PATCH /meetings/{id}`, `GET /meetings/{id}/ics` | Change a meeting, or get its calendar file |
| `POST /agents/rag` | Ask |
| `GET, POST /agents/event-discovery` | Events |
| `POST /agents/academic-intelligence` | Study plan |
| `GET /device/notices` | New notices for the phone and Windows apps |
| `GET /releases` | The newest app versions |
