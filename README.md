# Cadence — Student Scheduling, Contacts & Academic Intelligence Platform

Original scheduling, availability coordination, contact management, and agentic academic productivity platform for **SRMIST Kattankulathur (B.Tech)**.

## Architecture
- **Web & Shared API**: Next.js 15 (App Router, TypeScript, Tailwind CSS v4, Framer Motion, Recharts) on **Vercel**.
- **Database, Auth, Realtime, Queues & RAG**: **Supabase PostgreSQL 17** (`ap-south-1`, Mumbai) with:
  - Strict Row-Level Security (RLS) on all 41 tables
  - `btree_gist` atomic double-booking exclusion constraint on `meetings`
  - `pgvector` HNSW (384-dim deterministic embeddings) + `tsvector` GIN hybrid RRF search
  - `pg_cron` + `SKIP LOCKED` durable job queue
- **Android APK**: React Native + Expo + TypeScript (`apps/mobile`) with floating **Pip** companion bubble & local notifications.
- **Windows Desktop Pet `.exe`**: Tauri v2 + Rust (`apps/desktop`) with transparent, always-on-top, draggable **Pip** desktop pet synced to live SRM day orders & system tray.
- **Three Bounded AI Agents**:
  1. **Event Discovery Agent** (`/api/v1/agents/event-discovery`) — 17 SRM KTR & Chennai sources.
  2. **Academic Intelligence Agent** (`/api/v1/agents/academic-intelligence`) — Enrollments, attendance/marks watch, live SRM PYQ API coverage, conflict-free study proposals.
  3. **Live SRM RAG Assistant** (`/api/v1/agents/rag`) — Exact SQL tool calls + hybrid `pgvector` + FTS + configurable OpenAI-compatible LLM (`LLM_BASE_URL` / `LLM_API_KEY`, server-side only).

## Verified Data & CSV Audit
| Source | Records | Status |
|---|---:|---|
| `D:\SRM ADM DATA\reports\KTR BTech academic calendar.csv` | 365 dates (`2026-07-01 .. 2027-06-30`) | Loaded in Supabase |
| `D:\gocal_rows.csv` | 365 rows (12 diffs vs official Academia) | Reconciled & logged in `calendar_reconciliation_diffs` |
| `KTR BTech schedule feed.json` | 120 batch slot templates (Batches 1 & 2) | Loaded in Supabase |
| `KTR department coverage.csv` | 82 rows (61 dept rows + 20 minor teaching units) | Exported to `srm_public_verified.json` & `/api/v1/academics/catalog` |
| `public-ktr\academia.sqlite3` | 5,238 public records across 246 sources | Exported (1,091 curriculum 2026 rows, 122 programs, 31 minors, 106 PDFs, 872 distinct faculty URLs) |
| Historical Room Inventory (2021) | 342 rows | Loaded in Supabase (`historical_reference`) |
| Live Verified Events (Jan–Mar 2027) | 11 SRM KTR & Chennai events | Loaded in Supabase & RAG index |
| Study Resource Connectors | 11 verified platforms | Loaded in Supabase |

## Local Commands
```bash
npm install
npm run test --workspace=@cadence/shared
npm run dev
npm run build
```

## Phase 3 Academia Sync Bridge (reuses `D:\SRM ADM DATA`)
```bash
python scripts/academia_sync_bridge.py --term 2026-27-even --include-personal --out academia_snapshot.json
```
Import the sanitized JSON via **Academics → Import Academia Snapshot**. Zero passwords or DPAPI cookie vaults leave your Windows device.

## Security Note
- Never commit `.env.local` or set `LLM_API_KEY` / `SUPABASE_SERVICE_ROLE_KEY` with a `NEXT_PUBLIC_` prefix.
- Compiled APK and `.exe` installers are distributed via the separate public releases repo (`nagasaipradhyumnapoola/cadence-srm-releases`) containing zero source code or secrets.
