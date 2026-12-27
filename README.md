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

- [Why Cadence](#why-cadence)
- [What it does](#what-it-does)
- [Pictures](#pictures)
- [Get the apps](#get-the-apps)
- [Start in five steps](#start-in-five-steps)
- [How it works](#how-it-works)
- [The three AI helpers](#the-three-ai-helpers)
- [Privacy and safety](#privacy-and-safety)
- [Known limits](#known-limits)
- [Questions people ask](#questions-people-ask)
- [For developers](#for-developers)
- [Team](#team)
- [Credits](#credits)

## Why Cadence

A student's day at SRM is spread over many places. Class times are on one site, exam dates are in a chat group, notes are in someone's drive, and SRM's day orders decide which classes are on.

Cadence puts all of it on one screen. You bring your timetable in by copying a page from SRM's site and pasting it once. Then it knows your day.

It is free, and you can use the study library, the calendar, the events and Ask without an account.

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
| **Android** | [`Cadence-SRM-v1.4.0.apk`](https://web-mrud.vercel.app/files/Cadence-SRM-v1.4.0.apk) | Android 8 or newer |
| **Windows** | [`Cadence-Desktop-v1.4.0.exe`](https://web-mrud.vercel.app/files/Cadence-Desktop-v1.4.0.exe) | 64-bit Windows 10 or 11 |

Both are also on the [Downloads page](https://web-mrud.vercel.app/downloads).

- **Android:** open the file and allow your browser to install apps when asked. Install over the old version to keep your sign-in.
- **Windows:** open the file. Windows may say the publisher is unknown, because the file is not signed.
- [`SHA256SUMS.txt`](https://web-mrud.vercel.app/files/SHA256SUMS.txt) lists the checksum of each file, so you can check that a download is complete and unchanged.

Both apps show the live site, so new features arrive without a new download. A new version is only needed when the app itself changes, such as its notifications or the SRM sign-in.

**Notifications:** sign in inside the app, then turn them on in **Settings**. The Android app checks about every 15 minutes, also when it is closed. The Windows app checks about every 2 minutes while it runs, also from the tray.

## Start in five steps

1. Open [web-mrud.vercel.app](https://web-mrud.vercel.app) and create an account. Confirm it from the email you get.
2. In the Android or Windows app, open **Connect SRM** and sign in on SRM's own page. Your timetable, attendance, test marks and faculty come in by themselves.
3. **Today**, **Courses** and **Calendar** fill in, also on the website. They update by themselves whenever you use the app. Exam timetable and results are on SRM's Student Portal, which does not allow apps to read it, so copy those pages under **Connect SRM**.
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
| `supabase` | The database, step by step, with the SRM calendar, curriculum and rooms |
| `scripts` | Tools that build the study library and the SRM data |
| `docs` | The project report, and notes for people who work on Cadence |

The database refuses two bookings at the same time by itself, so two guests can never take the same slot. Every table has row level security, so a student can only read their own rows and what was shared with them.

For the full story in simple words, read the [project report (PDF)](docs/Cadence-Project-Report.pdf).

## The three AI helpers

| Helper | Job |
|---|---|
| **Ask** | Answers questions using the SRM calendar, library, events and web search, and links to what it used. Results dates and other news are searched live. |
| **Events** | Searches the web for coming events, reads the pages, and keeps an event only when its page backs up the name, date and place. One search serves everyone for 12 hours. |
| **Study plan** | For signed-in students. Looks at your courses, attendance and free hours, and suggests study times that do not clash. |

The AI models are free, public ones, so they allow only so many questions a day.

Some free models may learn from what they are sent. Those never receive a student's own records. When no other model is free, Cadence answers questions about your records itself, without any AI.

## Privacy and safety

- **Your SRM password never reaches Cadence.** You type it on SRM's own page. The app keeps only the sign-in SRM gives back, locked on your device, and never sends it to us. Cadence reads your Academia timetable and attendance pages and changes nothing. Register and phone numbers are not kept. You can disconnect, and delete what came from SRM, at any time.
- **Your data is yours.** Each student's rows are closed to other students, by rules inside the database.
- **Links in answers are checked.** Addresses the AI makes up are removed, and only SRM's own sites are called official.
- **App notices use a separate key** that can do nothing but read new notices. It stops when you sign out, change your password, or choose "Turn off everywhere" in Settings.
- **Emails have limits,** so a booking page cannot be used to flood someone.

## Known limits

- Notifications outside the page need the Android or Windows app. iPhones and plain browsers show them only inside Cadence.
- Connecting to SRM needs the Android or Windows app, because browsers do not let one website read another. It updates while you use the app, not while it is closed.
- SRM has no official connection for apps. If SRM changes its pages, updates can stop until Cadence is changed too. What you had stays.
- The free AI and web search allow few questions a day. Ask can be busy when many people use it.
- Library files belong to the people who shared them, so a link can stop working.
- The SRM calendar covers July 2026 to June 2027. Always check important dates on SRM's own site.
- There are no payments, no two-way Google Calendar sync and no automatic reminder emails.

## Questions people ask

**Is it free?** Yes.

**Do I need an account?** Only for your own things: courses, notes, tasks, class exams and booking links.

**Do I have to give my SRM password?** No. You type it on SRM's own page, which opens inside the app. Cadence cannot see it.

**Is this an official SRM app?** No. It is a student project.

**Does it work on an iPhone?** Yes, in the browser. Notifications outside the page need the Android or Windows app.

**Can I trust the dates?** The calendar comes from SRM's published one, and class exams come from your class rep. Always check important dates on SRM's own site.

## For developers

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/nagasaipradhyumnapoola/cadence-srm.git
cd cadence-srm
npm install
npm run dev
```

Then open the address it prints, normally <http://localhost:3000>. `npm test` runs the tests, and `npm run typecheck` checks the types.

> [!IMPORTANT]
> Without your own Supabase settings, your copy uses the **live** database. Accounts and bookings you make there are real.

Your own database, the settings, building the two apps, putting a site online and the list of server addresses are in [docs/MAINTAINING.md](docs/MAINTAINING.md).

## Team

Cadence is made by **Naga Sai Pradhyumna Poola** and **Harshit Agarwal**.

## Credits

The study library links to work shared by [THE HELPER](https://www.thehelpers.tech/), [CampusVerse](https://campusverse-srm.vercel.app/), [pulkitshringi](https://github.com/pulkitshringi), [pandeydhruv2001](https://github.com/pandeydhruv2001), [kunalkeshan](https://github.com/kunalkeshan), [BharathwajManoharan](https://github.com/BharathwajManoharan), [orbit-psd2](https://github.com/orbit-psd2), [utkarshtambe10](https://github.com/utkarshtambe10), [rajsrm2021](https://github.com/rajsrm2021) and [srikrithisanthanam](https://github.com/srikrithisanthanam). Thank you.

Cadence is a student project. It is not made or approved by SRM Institute of Science and Technology.
