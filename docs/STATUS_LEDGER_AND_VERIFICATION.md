# Cadence SRM — Phase-wise Implementation Status Ledger & Verification Report

Generated: **2026-12-25 (Asia/Kolkata)**

## 1. Phase-wise Status Ledger

| Phase | Scope | Status | Verification Evidence |
|---|---|---|---|
| **Phase 1** | Existing academic data & CSV integration (`D:\SRM ADM DATA` + `D:\gocal_rows.csv` + `KTR department coverage.csv` + `public-ktr\academia.sqlite3`) | **Done (Live)** | 365 calendar days, 120 batch slots, 12 reconciliation diffs, 342 historical rooms live in Supabase. 5,238 public scraper records audited & exported to `srm_public_verified.json` (1,091 curriculum 2026 rows, 122 programs, 82 dept CSV rows, 31 minors, 106 PDFs, 872 distinct faculty URLs). |
| **Phase 2** | Core Scheduling, Meetings, Availability, Contacts & Calendar | **Done (Live DB + Web Build)** | 41 RLS-protected tables, `meetings_no_double_booking_1on1` GiST exclusion lock, `book_public_meeting` RPC, `.ics` export, QR share, 1-time links, Contact CRM (notes/followups/messaging/categories/favorites), Day/Month Calendar, separate student-reported attendance log. |
| **Phase 3** | Academia / eVarsity Continuous Sync Bridge | **Done (Bridge + Import API)** | `scripts/academia_sync_bridge.py` wraps `D:\SRM ADM DATA` (no scraper rebuild, no passwords/cookies exported). `/api/v1/academia/import` detects conflicts and emits rescheduling proposals & notifications. |
| **Phase 4** | AI Agent 1: Autonomous Event Discovery | **Done (Live Verified)** | 17 SRM KTR & Chennai sources seeded, 11 real verified early-2027 events live (`Inter-Domain Hackathon 2027`, `Shaastra 2027`, `DeFy '27`, `Hackcelerate '27`, `WQCASIS-2027`, etc.). Live scan + FreeLLM synthesis verified HTTP 200. |
| **Phase 5** | AI Agent 2: Academic Intelligence & PYQ Engine | **Done (Live PYQ Verified)** | 11 verified study resource connectors seeded. Live proxy to `srm-pyq-api.onrender.com` verified HTTP 200. Topic frequency bar chart + coverage disclaimer + conflict-free study session proposals. |
| **Phase 6** | AI Agent 3: Live SRM RAG Assistant | **Done (Live Tool-Calling Verified)** | Hybrid `pgvector` HNSW (384-dim deterministic embeddings) + `tsvector` GIN RRF RPC (`search_knowledge_hybrid_text`) + exact SQL tools + FreeLLM verified live with **`qwen/qwen3.8-27b`**, `fallback=False`, `tools=['get_day_order','get_upcoming_events']`, 6 source citations. |
| **Phase 7** | Backend Automation & Agent Orchestration | **Done (Live `pg_cron`)** | 3 `pg_cron` jobs scheduled on Supabase `ap-south-1`, `job_queue` with `FOR UPDATE SKIP LOCKED`, `agent_runs` + `audit_logs` tables, `/api/v1/jobs/drain` endpoint ready. |
| **Phase 8** | Notifications & Communication | **Done (Live Realtime)** | Supabase Realtime enabled on `notifications`, `meetings`, `messages`, `agent_runs`. Read/snooze/dismiss inbox, quiet hours schema, Android `POST_NOTIFICATIONS` channel & `ClassReminderReceiver`. |
| **Phase 9** | Original Premium UI/UX + Animated **Pip** Pet | **Done (Verified HTTP 200)** | Original Emerald-Teal / Terracotta-Amber / Alabaster-Obsidian design system (zero Calendly blue). Dark mode, `prefers-reduced-motion`, Framer Motion spring animations, floating **Pip** companion across Web, Android APK & Windows `.exe`. |
| **Phase 10** | Deployment, Android APK & Windows `.exe` | **APK & EXE Live / Vercel Needs 1-Step Auth** | Private source repo pushed (`nagasaipradhyumnapoola/cadence-srm`). Public releases repo live (`v1.0.0`): `Cadence-SRM-v1.0.0.apk` (4.56 MB, `apksigner` verified) & `Cadence-Pip-Desktop-v1.0.0.exe` (11.16 MB, Tauri v2). Vercel MCP returned `403 forbidden` on `create_project` and local Vercel CLI is logged out — import `cadence-srm` on Vercel once to finish public URL. |
| **Phase 11** | Automated & End-to-End Verification | **Executed (Clearly Categorized Below)** | See Section 2. |

## 2. Verification Breakdown (Mocked vs Live vs Real-Device)

- **Unit Tests (Offline Deterministic)**: `packages/shared` Vitest suite — **7/7 passed** (365-day calendar, reconciled dates, batch slot inference, `unknown` academic state rule, buffers, group mutual-slot intersection, conflict detection).
- **Live Backend & Database Integration Tests**:
  - Supabase Postgres 17 (`kxzhwydnzkdqnwzcytqj`, `ap-south-1`): All 41 tables verified RLS-enabled; `meetings_no_double_booking_1on1` GiST exclusion active; 3 `pg_cron` jobs active; `search_knowledge_hybrid_text` verified live.
  - `scripts/e2e_api_verify.py` against local Next.js production server (`next build` + `next start`): All **13 HTML routes HTTP 200**, all **API checks HTTP 200**, auth guards **HTTP 401**, **SRM PYQ API live**, **FreeLLM `qwen/qwen3.8-27b` live tool calling (`fallback=False`)**.
- **Binary Artifact Verification**:
  - `Cadence-SRM-v1.0.0.apk`: Built with JDK 17 + Gradle 8.14.3 (`BUILD SUCCESSFUL`), cryptosigned and verified via `apksigner` (`SHA-256: 3feca3201521e42327caadb303fb27107ed33d27eaaad84e244db42a289dd390`), live HTTP downloadable from GitHub Releases CDN.
  - `Cadence-Pip-Desktop-v1.0.0.exe`: Compiled via Rust 1.97 + Tauri v2 (`release [optimized]`), 11.16 MB (`SHA-256: 635167234a56e1fbab606d5e1535bf0166e4037b6fbc14918f3b9ee765438188`), live HTTP downloadable from GitHub Releases CDN.
- **Not Yet Executed (Honest Disclosure)**:
  - **Public Vercel Production URL**: Blocked on Vercel project-creation authorization (`403 forbidden` on MCP token / local CLI logged out).
  - **Physical Android Device / Emulator Install & Launch + Push Delivery**: Not yet installed on a connected phone (`adb`) — and the APK & `.exe` currently point at `https://cadence-srm.vercel.app` (confirm/update once Vercel assigns the exact production URL).
  - **Authenticated Live Academia Portal Refresh**: Not triggered from the cloud (requires user's local Windows DPAPI vault via `scripts/academia_sync_bridge.py`).

## 3. Security Advisor Notes (`supabase_mcp get_advisors`)

- **0 Errors** across all 41 tables (RLS enabled everywhere, extensions isolated in `extensions` schema, no `security_invoker` view leaks, no `auth.role()` deprecations).
- **2 Intentional `WARN` lints**: `public.get_public_booking_context` and `public.book_public_meeting` are intentionally callable by `anon`/`authenticated` as `SECURITY DEFINER` RPCs so unauthenticated visitors can view opaque busy intervals (never titles/notes/private records) and book atomically without exposing `SUPABASE_SERVICE_ROLE_KEY`. Remediation docs: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
- **FreeLLM API Key & Cloud Reachability**: Key is stored strictly server-side (`.env.local` gitignored; never inside browser JS, APK, or EXE). When deploying to Vercel, add `LLM_BASE_URL` (public HTTPS tunnel or cloud OpenAI-compatible provider — `127.0.0.1` is unreachable from Vercel cloud) and `LLM_API_KEY` as server environment variables.
