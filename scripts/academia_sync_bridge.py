#!/usr/bin/env python3
"""
Cadence SRM — Full Sanitized Academia & eVarsity Snapshot Bridge.
Reads D:\\SRM ADM DATA SQLite databases directly (NEVER reads DPAPI cookie vaults,
passwords, or raw HTML captures) and exports everything Cadence needs to auto-fill:
  - Student profile scope (campus, program, department, semester, section, batch)
  - Enrolled courses (odd term + even registered electives)
  - eVarsity exam listings (dated & undated), internal marks, and course status history
  - Even-term offered electives metadata

Run:
  python scripts/academia_sync_bridge.py --account student-1 --out academia_snapshot.json
  python scripts/academia_sync_bridge.py --account student-1 --refresh --out academia_snapshot.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

SCRAPER_DIR = Path(r"D:\SRM ADM DATA")
PYTHON_EXE = SCRAPER_DIR / ".venv" / "Scripts" / "python.exe"


def _sha(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()[:32]


def extract_account_snapshot(account_alias: str = "student-1", include_private: bool = True) -> dict:
    account_dir = SCRAPER_DIR / "data" / account_alias
    acad_db = account_dir / "academia.sqlite3"
    evar_db = account_dir / "evarsity" / "academia.sqlite3"

    if not acad_db.exists():
        raise FileNotFoundError(f"Academia SQLite not found at {acad_db}")

    profile: dict = {
        "campus": "KTR",
        "program": "B.Tech",
    }
    enrollments: list[dict] = []
    records: list[dict] = []
    offered_electives: list[dict] = []
    sources_meta: list[dict] = []

    con = sqlite3.connect(acad_db)
    con.row_factory = sqlite3.Row
    for src in con.execute("SELECT id, kind, scope, status, verified_at, rows FROM sources"):
        sc = json.loads(src["scope"] or "{}")
        sources_meta.append({
            "id": src["id"],
            "kind": src["kind"],
            "status": src["status"],
            "verified_at": src["verified_at"],
            "rows": src["rows"],
        })
        if src["kind"] in ("enrollments", "registered_electives", "electives"):
            for k in ("campus", "program", "department", "specialization", "faculty", "section"):
                if sc.get(k) and not profile.get(k):
                    profile[k] = sc[k]
            if sc.get("batch") and not profile.get("batch"):
                try:
                    profile["batch"] = int(sc["batch"])
                except ValueError:
                    pass
            if src["kind"] == "enrollments" and sc.get("semester"):
                try:
                    profile["semester"] = int(sc["semester"])
                except ValueError:
                    pass
            if sc.get("term"):
                if src["kind"] == "enrollments":
                    profile["enrollment_term"] = sc["term"]
                elif src["kind"] == "registered_electives":
                    profile["even_term"] = sc["term"]

        if not include_private:
            continue

        if src["kind"] in ("enrollments", "registered_electives"):
            term = sc.get("term") or "2026-27-odd"
            for rec in con.execute("SELECT payload FROM records WHERE source_id = ?", (src["id"],)):
                p = json.loads(rec["payload"])
                code = (p.get("course_code") or "").strip().upper()
                slot = (p.get("slot") or "").strip().upper()
                if not code:
                    continue
                enrollments.append({
                    "term": term,
                    "course_code": code,
                    "course_title": (p.get("title") or code).strip(),
                    "slot_label": slot,
                    "course_type": p.get("course_type") or p.get("category") or p.get("registration_type"),
                    "room": p.get("room"),
                    "credits": float(p["credits"]) if isinstance(p.get("credits"), (int, float)) else None,
                    "faculty_name": p.get("faculty_name"),
                    "source_type": f"academia_{src['kind']}",
                    "verified_at": src["verified_at"],
                })
        elif src["kind"] == "electives":
            for rec in con.execute("SELECT payload FROM records WHERE source_id = ?", (src["id"],)):
                p = json.loads(rec["payload"])
                offered_electives.append({
                    "term": sc.get("term") or "2026-27-even",
                    "course_code": (p.get("course_code") or "").strip().upper(),
                    "title": (p.get("title") or "").strip(),
                    "slot": p.get("slot"),
                    "credits": p.get("credits"),
                    "course_type": p.get("course_type"),
                    "capacity": p.get("capacity"),
                })
    con.close()

    # eVarsity (exams, internal marks, course status)
    if include_private and evar_db.exists():
        econ = sqlite3.connect(evar_db)
        econ.row_factory = sqlite3.Row
        for src in econ.execute("SELECT id, kind, status, verified_at, rows FROM sources"):
            sources_meta.append({
                "id": src["id"],
                "kind": src["kind"],
                "status": src["status"],
                "verified_at": src["verified_at"],
                "rows": src["rows"],
            })
            for rec in econ.execute("SELECT payload FROM records WHERE source_id = ?", (src["id"],)):
                p = json.loads(rec["payload"])
                code = (p.get("course_code") or "").strip().upper()
                title = (p.get("title") or code).strip()
                if src["kind"] == "marks":
                    score = p.get("score")
                    mx = p.get("max_score")
                    pct = round((score / mx) * 100, 1) if isinstance(score, (int, float)) and isinstance(mx, (int, float)) and mx > 0 else None
                    records.append({
                        "record_type": "marks",
                        "term": "2026-27-odd",
                        "course_code": code,
                        "title": title,
                        "metric_value": score,
                        "metric_max": mx,
                        "percentage": pct,
                        "metadata": {"assessment": p.get("assessment"), "source_url": p.get("source_url")},
                        "content_hash": _sha(f"marks|{code}|{score}|{mx}"),
                        "verified_at": src["verified_at"],
                    })
                elif src["kind"] == "exam_listings":
                    records.append({
                        "record_type": "exam",
                        "term": p.get("exam_session_as_published") or "2026-27-odd",
                        "course_code": code,
                        "title": title,
                        "exam_date": p.get("exam_date"),
                        "start_time": p.get("start_time"),
                        "end_time": p.get("end_time"),
                        "hall": p.get("hall"),
                        "metadata": {
                            "semester": p.get("semester"),
                            "session": p.get("session"),
                            "date_state": p.get("date_state"),
                            "source_url": p.get("source_url"),
                        },
                        "content_hash": _sha(f"exam|{code}|{p.get('exam_date')}|{p.get('exam_session_as_published')}"),
                        "verified_at": src["verified_at"],
                    })
                elif src["kind"] == "course_status":
                    records.append({
                        "record_type": "course_status",
                        "term": p.get("completed_month") or "history",
                        "course_code": code,
                        "title": title,
                        "metric_value": p.get("credits"),
                        "grade": p.get("grade"),
                        "metadata": {
                            "course_category": p.get("course_category"),
                            "attempts": p.get("attempts"),
                            "completed_month": p.get("completed_month"),
                            "source_url": p.get("source_url"),
                        },
                        "content_hash": _sha(f"status|{code}|{p.get('completed_month')}|{p.get('grade')}"),
                        "verified_at": src["verified_at"],
                    })
        econ.close()

    # Compose crisp bio suggestion strictly from verified scope
    bio_parts = [profile.get("program", "B.Tech")]
    if profile.get("department"):
        bio_parts.append(profile["department"])
    if profile.get("section"):
        bio_parts.append(f"Sec {profile['section']}")
    if profile.get("batch"):
        bio_parts.append(f"Batch {profile['batch']}")
    bio_parts.append(f"SRMIST {profile.get('campus', 'KTR')}")
    profile["suggested_bio"] = " · ".join(bio_parts)

    bundle = {
        "schema_version": 2,
        "portal": "academia+evarsity",
        "account_alias": account_alias,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": profile,
        "batch": profile.get("batch"),
        "semester": profile.get("semester"),
        "section": profile.get("section"),
        "department": profile.get("department"),
        "enrollments": enrollments,
        "records": records,
        "offered_electives": offered_electives,
        "sources": sources_meta,
    }
    raw = json.dumps(bundle, sort_keys=True, default=str).encode("utf-8")
    bundle["content_hash"] = hashlib.sha256(raw).hexdigest()
    return bundle


def main():
    parser = argparse.ArgumentParser(description="Export sanitized Academia/eVarsity snapshot for Cadence auto-fill")
    parser.add_argument("--account", default="student-1")
    parser.add_argument("--out", default=r"d:\SRM Calendly\academia_snapshot.json")
    parser.add_argument("--refresh", action="store_true", help="Run live academia sync --schedule before export")
    parser.add_argument("--stdout", action="store_true", help="Print JSON to stdout instead of file")
    args = parser.parse_args()

    if args.refresh and PYTHON_EXE.exists():
        import subprocess
        subprocess.run([str(PYTHON_EXE), "-m", "academia", "--account", args.account, "sync", "--schedule"], cwd=SCRAPER_DIR, timeout=180)

    bundle = extract_account_snapshot(args.account, include_private=True)
    if args.stdout:
        print(json.dumps(bundle))
    else:
        Path(args.out).write_text(json.dumps(bundle, indent=2), encoding="utf-8")
        print(
            f"Wrote {args.out}: profile={bundle['profile']} | "
            f"enrollments={len(bundle['enrollments'])} | records={len(bundle['records'])} | "
            f"offered_electives={len(bundle['offered_electives'])} | hash={bundle['content_hash'][:12]}"
        )


if __name__ == "__main__":
    main()
