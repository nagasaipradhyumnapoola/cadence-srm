#!/usr/bin/env python3
"""
Cadence SRM — Phase 3 Bridge to existing D:\\SRM ADM DATA scraper engine.
Does NOT rebuild or duplicate the scraper. Reads its verified outputs and optionally
triggers `academia sync --schedule`, then emits a sanitized JSON bundle for import
into Cadence via /api/v1/academia/import (never includes passwords or cookie vaults).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

SCRAPER_DIR = Path(r"D:\SRM ADM DATA")
PYTHON_EXE = SCRAPER_DIR / ".venv" / "Scripts" / "python.exe"
FEED_PATH = SCRAPER_DIR / "reports" / "KTR BTech schedule feed.json"
READINESS_PATH = SCRAPER_DIR / "reports" / "KTR scheduling readiness.json"


def run_scraper_sync(term: str | None = None, include_personal: bool = False) -> dict:
    if not PYTHON_EXE.exists():
        raise FileNotFoundError(f"Scraper virtualenv not found at {PYTHON_EXE}")

    cmd = [str(PYTHON_EXE), "-m", "academia", "sync", "--schedule"]
    proc = subprocess.run(cmd, cwd=SCRAPER_DIR, capture_output=True, text=True, timeout=180)
    export_cmd = [str(PYTHON_EXE), "-m", "academia", "schedule-export"]
    if term:
        export_cmd += ["--term", term]
    if include_personal:
        export_cmd += ["--include-personal"]
    exp = subprocess.run(export_cmd, cwd=SCRAPER_DIR, capture_output=True, text=True, timeout=120)
    payload = json.loads(exp.stdout) if exp.returncode == 0 and exp.stdout.strip().startswith("{") else {}
    return {
        "sync_exit_code": proc.returncode,
        "sync_stderr": proc.stderr[-500:] if proc.stderr else "",
        "export_exit_code": exp.returncode,
        "payload": payload,
    }


def build_sanitized_bundle(feed: dict, include_personal: bool = False) -> dict:
    raw = json.dumps(feed, sort_keys=True).encode("utf-8")
    content_hash = hashlib.sha256(raw).hexdigest()
    enrollments = []
    if include_personal and "private_account_schedule" in feed:
        seen = set()
        for cp in feed["private_account_schedule"].get("course_periods", []):
            scope = cp.get("scope", {})
            for opt in cp.get("options", []):
                key = (scope.get("term", "2026-27-odd"), opt.get("course_code", ""), opt.get("slot", ""))
                if key in seen or not opt.get("course_code"):
                    continue
                seen.add(key)
                enrollments.append({
                    "term": key[0],
                    "course_code": opt["course_code"],
                    "course_title": opt.get("title") or opt["course_code"],
                    "slot_label": opt.get("slot") or "",
                    "course_type": opt.get("course_type"),
                    "room": opt.get("room"),
                })

    return {
        "schema_version": 1,
        "portal": "academia+evarsity",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "content_hash": content_hash,
        "coverage": feed.get("coverage", {}),
        "calendar_days_count": len(feed.get("calendar_days", [])),
        "batch_slot_templates_count": len(feed.get("batch_slot_templates", [])),
        "enrollments": enrollments,
        "source_catalog": list(feed.get("source_catalog", {}).keys()),
    }


def main():
    parser = argparse.ArgumentParser(description="Bridge D:\\SRM ADM DATA to Cadence")
    parser.add_argument("--refresh", action="store_true", help="Run live academia sync --schedule first")
    parser.add_argument("--term", default="2026-27-even")
    parser.add_argument("--include-personal", action="store_true")
    parser.add_argument("--out", default="d:\\SRM Calendly\\academia_snapshot.json")
    args = parser.parse_args()

    if args.refresh:
        res = run_scraper_sync(term=args.term, include_personal=args.include_personal)
        feed = res["payload"] or json.loads(FEED_PATH.read_text(encoding="utf-8"))
        bundle = build_sanitized_bundle(feed, include_personal=args.include_personal)
        bundle["sync_exit_code"] = res["sync_exit_code"]
    else:
        feed = json.loads(FEED_PATH.read_text(encoding="utf-8"))
        bundle = build_sanitized_bundle(feed, include_personal=args.include_personal)
        if READINESS_PATH.exists():
            bundle["readiness"] = json.loads(READINESS_PATH.read_text(encoding="utf-8"))

    Path(args.out).write_text(json.dumps(bundle, indent=2), encoding="utf-8")
    print(f"Wrote sanitized snapshot to {args.out} (hash={bundle['content_hash'][:12]})")


if __name__ == "__main__":
    main()
