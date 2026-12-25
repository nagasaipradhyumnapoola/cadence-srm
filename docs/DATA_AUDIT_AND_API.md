# Cadence SRM — Complete Data Audit, CSV Reconciliation & API Reference

Verified on **25 December 2026** (Asia/Kolkata).

## 1. CSV & Scraper Inventory Audit

| File / Database | Size | Rows / Scope | Verification & Integration |
|---|---:|---:|---|
| `D:\SRM ADM DATA\reports\KTR BTech academic calendar.csv` | 68,754 B | 365 dates (`2026-07-01 .. 2027-06-30`) | **Canonical.** 184 odd-term + 181 even-term dates, 176 day orders, 24 holidays. Seeded into `public.academic_calendar_days`. |
| `D:\gocal_rows.csv` | 18,447 B | 365 rows, 0 duplicates | **Secondary comparison.** All 365 dates match. **12 differences detected** and logged in `public.calendar_reconciliation_diffs` (7 day-order diffs, 5 event-title diffs). |
| `D:\SRM ADM DATA\reports\KTR department coverage.csv` | 25,446 B | 82 rows (Dentistry 17, Health Sciences 4, Law 1, Medicine 40, Minor 20) | Exported cleanly into `apps/web/src/data/srm_public_verified.json` & served by `GET /api/v1/academics/catalog?section=departments`. |
| `D:\SRM ADM DATA\data\public-ktr\academia.sqlite3` | 2.8 MB | 246 sources, 5,238 public records | Exported: 122 admissions programs, 31 minor options, 1,091 Regulation-2026 curriculum rows, 106 archived PDFs, 872 distinct faculty URLs (counts only), 2 failed HTTP 403 sources transparently logged. |
| `D:\SRM ADM DATA\reports\KTR BTech schedule feed.json` | 305,990 B | 120 batch slot templates (Batches 1 & 2) | Seeded into `public.batch_slot_templates` and bundled offline in `packages/shared/data/srm_calendar_2026_27.json`. |
| `D:\SRM ADM DATA\reports\KTR public academic data supplement.json` | 1.1 MB | 1,091 curriculum rows, 342 historical rooms, 106 PDF manifests, 97 OCR pages | 342 rooms seeded into `public.campus_rooms` (`historical_reference`). Current occupancy explicitly marked unverified. |
| `D:\SRM ADM DATA\data\student-1\academia.sqlite3` | 229 KB | Private account (aggregate counts: 365 cal, 120 slots, 11 electives, 9 enrollments, 1 reg elective) | **Kept strictly private.** Never published publicly; imported per-user via `scripts/academia_sync_bridge.py`. |
| `D:\SRM ADM DATA\data\student-1\evarsity\academia.sqlite3` | 49 KB | Private account (aggregate counts: 23 course_status, 7 marks, 7 exam_listings) | **Kept strictly private.** Never exposed in public endpoints. |
| `D:\SRM ADM DATA\data\coverage\coverage.sqlite3` | 69 KB | 17 tracked datasets, 19 status transitions | Surfaced in Academics → Scraper Audit & CSV Diffs. |

## 2. Exact Reconciliation Diffs (`KTR BTech academic calendar.csv` vs `gocal_rows.csv`)

- **Day Orders (7 diffs — official Academia CSV has day orders, `gocal_rows.csv` had `-`)**: `2026-10-24` (DO 3), `2026-12-08` (DO 4), `2026-12-09` (DO 5), `2026-12-10` (DO 1), `2026-12-11` (DO 2), `2026-12-14` (DO 3), `2026-12-15` (DO 4).
- **Event Titles (5 diffs)**: `2026-11-09` (`Holiday`), `2026-12-15` (`Last Working Day - PG Diploma First Year`), `2027-01-06` (full B.Tech I–IV + M.Tech/B.Arch/B.Des/Minor scope vs II–IV), `2027-01-07` (same), `2027-05-05` (same).
- **Excluded Out-of-Scope Campus Documents** (from `KTR web research ledger.json`): Vadapalani 2026–27 odd, Sonepat Nov 2026 exams, and SRM University-AP 2026–27 are explicitly excluded from KTR availability.

## 3. REST API Reference (`/api/v1/*`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Live DB status, Day Order, PYQ API health & LLM reachability |
| `GET` | `/api/v1/calendar` | Optional | Verified SRM calendar days, diffs, personal events & derived classes |
| `GET` | `/api/v1/availability` | Required | Interval-based `free` / `busy` / `unknown` slots for any date |
| `POST` | `/api/v1/availability` | Optional | Group mutual confirmed-free slot intersection across handles |
| `GET` | `/api/v1/public/booking/[handle]` | Public | Public event types + opaque busy intervals (never leaks titles/notes) |
| `POST` | `/api/v1/public/book` | Public | Atomic double-booking-safe booking via `book_public_meeting` RPC |
| `GET` | `/api/v1/meetings/[id]/ics` | Owner/Part. | RFC 5545 `.ics` calendar export |
| `GET` | `/api/v1/academics/catalog` | Public | Search 1,091 curriculum rows, 122 programs, 82 depts, 31 minors, 106 PDFs, diffs |
| `GET` | `/api/v1/academics/pyq` | Public | Live proxy & coverage analyzer for `srm-pyq-api.onrender.com` |
| `POST` | `/api/v1/academia/import` | Required | Ingest sanitized `D:\SRM ADM DATA` JSON snapshot + conflict detection |
| `GET/POST` | `/api/v1/agents/event-discovery` | Public/Auth | Agent 1: list verified events or run live source scan & summary |
| `POST` | `/api/v1/agents/academic-intelligence` | Required | Agent 2: analyze courses/marks/PYQs & propose conflict-free study blocks |
| `POST` | `/api/v1/agents/rag` | Public/Auth | Agent 3: SQL + hybrid `pgvector`/FTS RRF + FreeLLM structured tool calling |
| `GET` | `/api/v1/pet/status` | Public/Auth | Live **Pip** companion pet mood & Day Order for Web, APK & `.exe` |
| `GET` | `/api/v1/releases` | Public | Latest compiled `.apk` & `.exe` download metadata & SHA-256 checksums |
| `GET/POST` | `/api/v1/jobs/drain` | Cron Secret | Bounded resumable job queue drain endpoint |
