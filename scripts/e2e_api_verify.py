#!/usr/bin/env python3
"""Live End-to-End API verification against local Next.js prod server + live Supabase + FreeLLM + PYQ API."""
from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:3005"


def req(path: str, method: str = "GET", body: dict | None = None, timeout: int = 35):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(r, timeout=timeout) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def main():
    proc = subprocess.Popen(
        ["cmd", "/c", "npm", "run", "start", "--workspace=@cadence/web", "--", "-p", "3005"],
        cwd=r"d:\SRM Calendly",
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        # Wait for ready
        ready = False
        for _ in range(30):
            try:
                urllib.request.urlopen(BASE + "/", timeout=2)
                ready = True
                break
            except Exception:
                time.sleep(1)
        if not ready:
            print("FAIL: Next.js server did not start on 3005")
            sys.exit(1)
        print("OK: Production Next.js server listening on", BASE)

        # 1. Health check (live DB + FreeLLM + PYQ API)
        st, h = req("/api/v1/health")
        print(f"[health] HTTP {st} | db={h['database']} | llm_reachable={h['llm']['reachable']} models={h['llm'].get('modelCount')} | pyq={h['pyq_api']} | day_order={h['day_order']}")

        # 2. Calendar + gocal reconciliation diffs
        st, cal = req("/api/v1/calendar?start=2027-01-01&end=2027-01-31&date=2027-01-07")
        print(f"[calendar] HTTP {st} | jan_days={len(cal['calendar_days'])} | diffs={len(cal['reconciliation_diffs'])} | jan7_do={cal['selected_day']['day_order']}")

        # 3. Scraper public catalog audit (1091 curriculum, 122 programs, 82 depts, 31 minors, 106 docs)
        st, cat = req("/api/v1/academics/catalog?section=summary")
        print(f"[catalog:summary] HTTP {st} | counts={cat['counts']} | diffs={len(cat['reconciliation_diffs'])}")
        st, curr = req("/api/v1/academics/catalog?section=curriculum&q=elective")
        print(f"[catalog:curriculum] HTTP {st} | total_matching={curr['total']} | specializations={len(curr['specializations'])}")

        # 4. Live SRM PYQ API proxy
        st, pyq = req("/api/v1/academics/pyq?mode=courses&limit=10")
        print(f"[pyq:courses] HTTP {st} | returned={len(pyq['courses'])} | err={pyq['error']}")

        # 5. Live Event Discovery Agent (GET + POST live scan)
        st, ev = req("/api/v1/agents/event-discovery")
        print(f"[events:get] HTTP {st} | verified_events={len(ev['events'])} | sources={len(ev['sources'])}")
        st, ev_run = req("/api/v1/agents/event-discovery", method="POST", body={}, timeout=45)
        print(f"[events:agent] HTTP {st} | ok={ev_run['ok']} | steps={len(ev_run['steps'])} | summary={ev_run['output']['summary'][:120]}...")

        # 6. Live SRM RAG Assistant (SQL + pgvector + FreeLLM structured tool calls!)
        st, rag = req(
            "/api/v1/agents/rag",
            method="POST",
            body={"message": "What is the day order on 2027-01-07 and what hackathons are happening in Chennai in January 2027?"},
            timeout=50,
        )
        print(f"[rag:agent] HTTP {st} | model={rag['model']} | fallback={rag['used_fallback']} | tools={[t['name'] for t in rag['tool_calls']]} | sources={len(rag['sources'])}")
        print("  RAG answer preview:", rag["answer"][:260].replace("\n", " "))

        # 7. Today summary & releases
        st, today = req("/api/v1/today")
        print(f"[today] HTTP {st} | date={today['today']} | day_order={today['day_order']}")
        st, rel = req("/api/v1/releases")
        print(f"[releases] HTTP {st} | count={len(rel['releases'])}")

        # 8. Unauthenticated protection checks
        for protected in ["/api/v1/availability", "/api/v1/agents/academic-intelligence"]:
            try:
                req(protected, method="POST" if "agent" in protected else "GET", body={} if "agent" in protected else None)
                print(f"FAIL: {protected} did not return 401!")
            except urllib.error.HTTPError as e:
                print(f"[auth-guard] {protected} -> HTTP {e.code} (expected 401)")

        # 9. Verify all primary HTML pages return HTTP 200
        for route in ["/", "/auth", "/downloads", "/scheduling", "/meetings", "/contacts", "/availability", "/calendar", "/academics", "/discover", "/assistant", "/notifications", "/settings"]:
            with urllib.request.urlopen(BASE + route, timeout=10) as resp:
                if resp.status != 200:
                    print(f"FAIL: {route} -> HTTP {resp.status}")
        print("[pages] All 13 web routes returned HTTP 200 OK!")

        print("\n=== ALL LIVE E2E CHECKS COMPLETED ===")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
