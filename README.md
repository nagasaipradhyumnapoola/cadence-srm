<p align="center">
  <a href="https://web-mrud.vercel.app"><img src="docs/images/banner.webp" alt="Cadence logo: a white sun with curling rays beside the word Cadence" width="100%" /></a>
</p>

<h3 align="center">Your day at SRM, in order</h3>

<p align="center">
  Classes, exam dates, past papers, notes, tasks and meetings for SRMIST Kattankulathur students.<br />
  On the web, on Android and on Windows.
</p>

<p align="center">
  <a href="https://web-mrud.vercel.app"><b>Open Cadence</b></a> &nbsp;|&nbsp;
  <a href="https://web-mrud.vercel.app/downloads"><b>Get the apps</b></a>
</p>

![Cadence home page: Your day at SRM, in order](docs/images/home.webp)

## Contents

- [What it does](#what-it-does)
- [Pictures](#pictures)
- [Get the apps](#get-the-apps)
- [Start using it](#start-using-it)
- [How it works](#how-it-works)
- [The three AI agents](#the-three-ai-agents)
- [Run it on your computer](#run-it-on-your-computer)
- [Settings](#settings)
- [Put it online](#put-it-online)
- [Addresses the server answers](#addresses-the-server-answers)
- [Privacy and safety](#privacy-and-safety)
- [Known limits](#known-limits)
- [Credits](#credits)

## What it does

| Part | What you get |
|---|---|
| **Today** | The day order, the class you are in, the next one, its room, your open tasks, and which courses need attention for 75% attendance. |
| **Study library** | 6,894 past papers, question banks, notes, lab files and books for 134 subjects, sorted by subject, unit and test. Most open inside Cadence. No account needed. |
| **Courses** | Attendance, marks, a "how many classes can I miss" calculator, an SGPA calculator, and the curriculum. |
| **My notes and Focus** | Your own notes by subject, and a study timer with a streak. |
| **Calendar** | SRM's 2026-27 calendar with day orders and holidays, together with your classes, exams, meetings and events. |
| **Tasks** | Type "DBMS assignment tomorrow 5pm" and it sets the date and time by itself. |
| **Class exams** | One person enters an internal exam once, and it shows in the calendar of everyone in the class. |
| **Events** | Hackathons, workshops and fests at SRM KTR and around Chennai, with new ones found on the web. |
| **Booking links** | Like Calendly: send a link, and people pick a time when you are free. Your classes count as busy. |
| **Ask** | An assistant that knows the SRM calendar, the library, the events and the web. It works without an account; sign in and it can use your own courses too. |

Booking links can have a gap before and after, a notice period, a daily limit, seats for a group, your own approval, and other hours on single days. Guests can move or cancel from their own link, and get an email. A poll finds a time that suits a whole group.

## Pictures

The names and marks below are made-up test data.

| Today | Attendance |
|---|---|
| ![Today page with the current class and the day as an arc](docs/images/today.webp) | ![Attendance for each course, with how many classes can be missed](docs/images/attendance.webp) |
| **Study library** | **Booking links** |
| ![Operating Systems notes sorted by unit](docs/images/library.webp) | ![Two meeting types with links to copy](docs/images/booking.webp) |

On a phone:

| Today | Calendar | Library | Ask |
|---|---|---|---|
| ![Today on a phone](docs/images/phone-today.webp) | ![Calendar on a phone, with day orders](docs/images/phone-calendar.webp) | ![Study library on a phone](docs/images/phone-library.webp) | ![Ask on a phone, with example questions](docs/images/phone-ask.webp) |

## Get the apps

| | File | Needs |
|---|---|---|
| **Android** | [`Cadence-SRM-v1.3.0.apk`](https://web-mrud.vercel.app/files/Cadence-SRM-v1.3.0.apk) | Android 8 or newer |
| **Windows** | [`Cadence-Desktop-v1.3.0.exe`](https://web-mrud.vercel.app/files/Cadence-Desktop-v1.3.0.exe) | 64-bit Windows 10 or 11 |

Both are also on the [Downloads page](https://web-mrud.vercel.app/downloads), and in this repository's [releases](https://github.com/nagasaipradhyumnapoola/cadence-srm/releases).

- **Android:** open the file and allow your browser to install apps when asked. Install over the old version to keep your sign-in.
- **Windows:** open the file. Windows may say the publisher is unknown, because the file is not signed.
- [`SHA256SUMS.txt`](https://web-mrud.vercel.app/files/SHA256SUMS.txt) lists the checksum of each file, so you can check that a download is complete and unchanged.

Both apps show the live site, so new features arrive without a new download. A new version is only needed when the app itself changes, such as its notifications.

**Notifications:** sign in inside the app, then turn them on in **Settings**. The Android app checks about every 15 minutes, also when it is closed. The Windows app checks about every 2 minutes while it runs, also from the tray.

## Start using it

1. Open [web-mrud.vercel.app](https://web-mrud.vercel.app) and create an account. Confirm it from the email you get.
2. Go to **Connect SRM**. Sign in on SRM's own site, copy the page, and paste it into Cadence. Timetable, attendance, marks, exam timetable and results each have their own page.
3. Check what was read, then save. **Today**, **Courses** and **Calendar** fill in.
4. For class exams, open **Exams** and type your class code, or start a class and share its code.
5. To let people book you, open **Meet**, then **Booking links**, and copy a link.

## How it works

```mermaid
flowchart LR
  A[Browser] --> W
  B[Android app] --> W
  C[Windows app] --> W
  W[Next.js site on Vercel] --> D[(Supabase: accounts and data)]
  W --> E[AI models]
  W --> F[Web search]
  W --> G[Gmail: booking emails]
  W --> H[Library files]
```

| Folder | What is in it |
|---|---|
| `apps/web` | The site and its server: Next.js 15, React 19, TypeScript, Tailwind CSS 4 |
| `apps/android` | The Android app: Java |
| `apps/desktop` | The Windows app: Tauri 2 and Rust |
| `apps/mobile` | An earlier Expo version of the phone app, not released |
| `packages/shared` | Rules used everywhere: SRM calendar, day orders, free times, reading SRM pages, reading typed tasks |
| `supabase/migrations` | The database, step by step. `supabase/seed` holds the calendar, curriculum and rooms |
| `scripts` | Tools that build the study library and the SRM data |
| `docs` | Notes on the data and earlier checks |

The database refuses two bookings at the same time by itself, so two guests can never take the same slot. Every table has row level security, so a student can only read their own rows and what was shared with them.

## The three AI agents

| Agent | Job |
|---|---|
| **Ask** | Answers questions using the SRM calendar, library, events and web search, and links to what it used. Results dates and other news are searched live. |
| **Events** | Searches the web for coming events, reads the pages, and keeps an event only when its page backs up the name, date and place. One search serves everyone for 12 hours. |
| **Study plan** | For signed-in students. Looks at your courses, attendance and free hours, and suggests study times that do not clash. |

**Which AI:** with no key set, Cadence uses free public models (OVHcloud first, then Kilo Gateway). They need no account but allow few questions. Adding one key from Gemini, Groq or OpenRouter raises the limit.

Some free models may learn from what they are sent. Those never receive a student's own records. When no other model is free, Cadence answers questions about your records itself, without any AI.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/nagasaipradhyumnapoola/cadence-srm.git
cd cadence-srm
npm install
npm run dev
```

Then open the address it prints, normally <http://localhost:3000>.

> [!IMPORTANT]
> Without your own Supabase settings, your copy uses the **live** database. Accounts and bookings you make there are real.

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

Every setting is optional. For a local copy, put them in `apps/web/.env.local`. For the live site, type them in Vercel under **Settings, Environment Variables**, then redeploy. [`.env.example`](.env.example) lists them all with notes.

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

## Addresses the server answers

All of these start with `/api/v1`.

| Address | Use |
|---|---|
| `GET /health` | Whether each part is connected |
| `GET /today`, `GET /calendar` | Day orders, holidays and the signed-in student's day |
| `GET /library`, `GET /library/file` | Search the study library and open a file |
| `GET /academics/catalog`, `/helper`, `/pyq` | Curriculum, study links and past papers |
| `POST /academia/import` | Save what was read from pasted SRM pages |
| `GET, POST /availability` | Free times and weekly hours |
| `GET /public/booking/{name}`, `POST /public/book` | What a guest sees, and booking a time |
| `PATCH /meetings/{id}`, `GET /meetings/{id}/ics` | Change a meeting, or get its calendar file |
| `POST /agents/rag` | Ask |
| `GET, POST /agents/event-discovery` | Events |
| `POST /agents/academic-intelligence` | Study plan |
| `GET /device/notices` | New notices for the phone and Windows apps |
| `GET /releases` | The newest app versions |

## Privacy and safety

- **Your SRM password never reaches Cadence.** You sign in on SRM's own site and paste a page. Register and phone numbers are not kept.
- **Your data is yours.** Each student's rows are closed to other students, by rules inside the database.
- **Links in answers are checked.** Addresses the AI makes up are removed, and only SRM's own sites are called official.
- **App notices use a separate key** that can do nothing but read new notices. It stops when you sign out, change your password, or choose "Turn off everywhere" in Settings.
- **Emails have limits,** so a booking page cannot be used to flood someone.

## Known limits

- Notifications outside the page need the Android or Windows app. iPhones and plain browsers show them only inside Cadence.
- The free AI and web search allow few questions a day. Ask can be busy when many people use it.
- Library files belong to the people who shared them, so a link can stop working.
- The SRM calendar covers July 2026 to June 2027. Always check important dates on SRM's own site.
- There are no payments, no two-way Google Calendar sync and no automatic reminder emails.

## Credits

The study library links to work shared by [THE HELPER](https://www.thehelpers.tech/), [CampusVerse](https://campusverse-srm.vercel.app/), [pulkitshringi](https://github.com/pulkitshringi), [pandeydhruv2001](https://github.com/pandeydhruv2001), [kunalkeshan](https://github.com/kunalkeshan), [BharathwajManoharan](https://github.com/BharathwajManoharan), [orbit-psd2](https://github.com/orbit-psd2), [utkarshtambe10](https://github.com/utkarshtambe10), [rajsrm2021](https://github.com/rajsrm2021) and [srikrithisanthanam](https://github.com/srikrithisanthanam). Thank you.

Cadence is a student project. It is not made or approved by SRM Institute of Science and Technology.
