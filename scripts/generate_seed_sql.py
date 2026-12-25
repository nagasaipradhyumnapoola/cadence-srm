#!/usr/bin/env python3
"""Generate verified SQL seed chunks from SRM ADM DATA + gocal_rows.csv."""
from __future__ import annotations

import csv
import datetime
import hashlib
import json
import math
import re
from pathlib import Path

ROOT = Path(r"d:\SRM Calendly")
OUT = ROOT / "supabase" / "seed"
OUT.mkdir(parents=True, exist_ok=True)

KTR_CSV = Path(r"D:\SRM ADM DATA\reports\KTR BTech academic calendar.csv")
GOCAL_CSV = Path(r"D:\gocal_rows.csv")
FEED_JSON = Path(r"D:\SRM ADM DATA\reports\KTR BTech schedule feed.json")
SUPP_JSON = Path(r"D:\SRM ADM DATA\reports\KTR public academic data supplement.json")

EMBED_DIM = 384


def sql_str(v) -> str:
    if v is None:
        return "NULL"
    s = str(v).replace("'", "''")
    return f"'{s}'"


def sql_json(v) -> str:
    return sql_str(json.dumps(v, ensure_ascii=False)) + "::jsonb"


def sha(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()[:32]


def fnv1a_32(s: str) -> int:
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def embed_text(text: str) -> str:
    """Deterministic 384-dim feature-hashed embedding (matches TS packages/shared/src/embeddings.ts)."""
    vec = [0.0] * EMBED_DIM
    cleaned = re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()
    tokens = [t for t in cleaned.split() if len(t) >= 2]
    features = []
    for i, tok in enumerate(tokens):
        features.append((f"w:{tok}", 1.5))
        if i + 1 < len(tokens):
            features.append((f"b:{tok}_{tokens[i+1]}", 1.2))
        if len(tok) >= 4:
            for j in range(len(tok) - 2):
                features.append((f"c:{tok[j:j+3]}", 0.35))
    for feat, weight in features:
        h = fnv1a_32(feat)
        idx = h % EMBED_DIM
        sign = 1.0 if ((h >> 16) & 1) == 0 else -1.0
        vec[idx] += sign * weight
    norm = math.sqrt(sum(x * x for x in vec))
    if norm > 0:
        vec = [x / norm for x in vec]
    return "'[" + ",".join(f"{x:.5f}" for x in vec) + "]'::extensions.vector"


def main():
    feed = json.loads(FEED_JSON.read_text(encoding="utf-8"))
    supp = json.loads(SUPP_JSON.read_text(encoding="utf-8"))

    # 1. Sources + Calendar + Diffs + Batch Slot Templates
    part1 = []
    sources = feed["source_catalog"]
    part1.append("-- Academic Sources")
    for sid, meta in sources.items():
        part1.append(
            "insert into public.academic_sources (id, label, source_type, source_url, scope, content_hash, status, last_checked_at, last_synced_at, record_count) values ("
            f"{sql_str(sid)}, {sql_str(meta.get('label') or sid)}, 'academia_verified', {sql_str(meta.get('url'))}, "
            f"{sql_json(meta.get('scope') or {'campus':'KTR','faculty':'Engineering and Technology'})}, "
            f"{sql_str(meta.get('content_hash') or sha(sid))}, 'synced', now(), "
            f"{sql_str(meta.get('verified_at') or '2026-12-25T03:50:55+00:00')}, {int(meta.get('rows') or 0)}"
            ") on conflict (id) do update set status='synced', last_checked_at=now(), source_url=excluded.source_url;"
        )
    part1.append(
        "insert into public.academic_sources (id, label, source_type, source_url, scope, status, last_synced_at, record_count) values ("
        "'gocal-rows-csv', 'Uploaded gocal_rows.csv (Secondary Comparison)', 'csv_secondary', 'local://D:/gocal_rows.csv', "
        "'{\"campus\":\"KTR\",\"role\":\"secondary_comparison\"}'::jsonb, 'reconciled', now(), 365"
        ") on conflict (id) do nothing;"
    )

    with KTR_CSV.open(encoding="utf-8-sig") as f:
        ktr_rows = list(csv.DictReader(f))
    ktr_by_date = {r["date"]: r for r in ktr_rows}

    with GOCAL_CSV.open(encoding="utf-8-sig") as f:
        gocal_rows = list(csv.DictReader(f))
    gocal_by_date = {}
    for r in gocal_rows:
        dt = datetime.datetime.strptime(f"{r['date']} {r['month']}", "%d %b '%y").strftime("%Y-%m-%d")
        gocal_by_date[dt] = r

    part1.append("\n-- Calendar Days (365 verified KTR Engineering dates)")
    cal_vals = []
    for r in ktr_rows:
        term = r["term"]
        src_id = "ktr-engineering-planner-2026-27-odd" if term == "2026-27-odd" else "ktr-engineering-planner-2026-27-even"
        day_ord = int(r["day_order"]) if r["day_order"].strip().isdigit() else None
        ev = r["event"].strip() or None
        cal_vals.append(
            f"({sql_str('cal-' + r['date'])}, {sql_str(r['date'])}::date, {sql_str(r['weekday'])}, {sql_str(term)}, "
            f"{day_ord if day_ord is not None else 'NULL'}, {sql_str(r['status'])}, {sql_str(ev)}, 'KTR', 'Engineering and Technology', "
            f"{sql_str(src_id)}, {sql_str(r['source_url'])}, {sql_str(r['verified_at'])}::timestamptz)"
        )
    part1.append(
        "insert into public.academic_calendar_days (id, date, weekday, term, day_order, status, event_title, campus, faculty, source_id, source_url, verified_at) values\n"
        + ",\n".join(cal_vals)
        + "\non conflict (date) do update set day_order=excluded.day_order, status=excluded.status, event_title=excluded.event_title, verified_at=excluded.verified_at;"
    )

    part1.append("\n-- Reconciliation Diffs (KTR Official CSV vs gocal_rows.csv)")
    diff_vals = []
    for dt in sorted(set(ktr_by_date) & set(gocal_by_date)):
        k_do = ktr_by_date[dt]["day_order"].strip() or "-"
        g_do = gocal_by_date[dt]["order"].strip() or "-"
        if k_do != g_do:
            diff_vals.append(
                f"({sql_str(dt)}::date, 'day_order', {sql_str(k_do)}, {sql_str(g_do)}, "
                "'KTR BTech academic calendar.csv', 'gocal_rows.csv', 'Used newer official Academia verified value')"
            )
        k_ev = " ".join((ktr_by_date[dt]["event"] or "").split())
        g_ev = " ".join((gocal_by_date[dt]["event"] or "").split())
        if k_ev != g_ev:
            diff_vals.append(
                f"({sql_str(dt)}::date, 'event_title', {sql_str(k_ev)}, {sql_str(g_ev)}, "
                "'KTR BTech academic calendar.csv', 'gocal_rows.csv', 'Used newer official Academia verified value')"
            )
    if diff_vals:
        part1.append(
            "insert into public.calendar_reconciliation_diffs (date, field, canonical_value, secondary_value, canonical_source, secondary_source, resolution) values\n"
            + ",\n".join(diff_vals)
            + "\non conflict (date, field, canonical_source, secondary_source) do nothing;"
        )

    part1.append("\n-- Batch Slot Templates (120 rows: Batch 1 & Batch 2, Day Orders 1-5, Periods 1-12)")
    slot_vals = []
    for item in feed["batch_slot_templates"]:
        d = item["data"]
        sc = item["scope"]
        slots_arr = "ARRAY[" + ",".join(sql_str(s) for s in (d.get("slots") or [])) + "]::text[]"
        src_id = item["sources"][0]["id"] if item.get("sources") else None
        ver_at = item["sources"][0]["verified_at"] if item.get("sources") else "2026-12-25T03:50:55+00:00"
        slot_vals.append(
            f"({sql_str(item['id'])}, {sql_str(sc.get('campus','KTR'))}, {sql_str(sc.get('faculty','Engineering and Technology'))}, "
            f"{sql_str(sc.get('term'))}, {int(sc['batch'])}, {int(d['day_order'])}, {int(d['period'])}, "
            f"{sql_str(d['start_time'])}::time, {sql_str(d['end_time'])}::time, {slots_arr}, {sql_str(src_id)}, {sql_str(ver_at)}::timestamptz)"
        )
    part1.append(
        "insert into public.batch_slot_templates (id, campus, faculty, term, batch, day_order, period, start_time, end_time, slots, source_id, verified_at) values\n"
        + ",\n".join(slot_vals)
        + "\non conflict (id) do update set slots=excluded.slots, start_time=excluded.start_time, end_time=excluded.end_time;"
    )

    # Event Sources (Phase 4)
    event_sources = [
        ("SRM Directorate of Student Affairs", "https://www.srmist.edu.in/directorate-of-student-affairs/", "official", "internal"),
        ("SRMIST Official Events", "https://www.srmist.edu.in/events/", "official", "internal"),
        ("Aaruush SRM", "https://www.aaruush.org/", "club", "internal"),
        ("SRM Insider", "https://srminsider.in/", "club", "internal"),
        ("GitHub Community SRMIST", "https://www.githubsrmist.in/", "club", "internal"),
        ("FOSS Club SRM", "https://www.fossclubsrm.in/", "club", "internal"),
        ("GDG On Campus SRM KTR", "https://gdg.community.dev/gdg-on-campus-srm-institute-of-science-technology-kattankulathur-india/", "club", "internal"),
        ("GDG Chennai", "https://gdg.community.dev/gdg-chennai/", "club", "external"),
        ("IIT Madras Events", "https://www.iitm.ac.in/", "official", "external"),
        ("IIT Madras Research Park", "https://respark.iitm.ac.in/", "official", "external"),
        ("Anna University", "https://www.annauniv.edu/", "official", "external"),
        ("VIT Chennai", "https://chennai.vit.ac.in/", "official", "external"),
        ("TiE Chennai", "https://chennai.tie.org/", "official", "external"),
        ("Devfolio Hackathons", "https://devfolio.co/hackathons", "aggregator", "external"),
        ("Unstop Competitions", "https://unstop.com/", "aggregator", "external"),
        ("Meetup Chennai", "https://www.meetup.com/find/in--chennai/", "aggregator", "external"),
        ("Eventbrite Chennai", "https://www.eventbrite.com/d/india--chennai/events/", "aggregator", "external"),
    ]
    part1.append("\n-- Verified Event Sources (Phase 4)")
    es_vals = [f"({sql_str(n)}, {sql_str(u)}, {sql_str(k)}, {sql_str(s)}, true)" for n, u, k, s in event_sources]
    part1.append(
        "insert into public.event_sources (name, url, source_kind, scope, is_active) values\n"
        + ",\n".join(es_vals)
        + "\non conflict (url) do nothing;"
    )

    # Study Resource Connectors (Phase 5)
    resources = [
        (None, "GradeX — SRM Academic Companion", "GradeX", "https://gradex.bond/", "tool", "2021/2026", "Attendance calculator, timetable viewer & GPA tools for SRM KTR."),
        (None, "EdutechSRM — Notes & Question Banks", "EdutechSRM", "https://edutechsrm.in/", "notes", "2021/2026", "Curated B.Tech semester notes and practice materials."),
        (None, "THE HELPER — SRM Student Utilities", "THE HELPER", "https://doit-ay.github.io/try/", "tool", "2021", "Open student academic utility links and guides."),
        (None, "CampusVerse SRM", "CampusVerse", "https://campusverse-srm.vercel.app/", "tool", "2021/2026", "Campus resources, clubs and study links for SRMIST."),
        (None, "SRM Insider E-LIB", "SRM Insider E-LIB", "https://elib.srminsider.in/", "library", "2021/2026", "Digital textbook & subject resource library maintained by SRM Insider."),
        (None, "SRM StudyHub PYQs", "SRM StudyHub", "https://srm-pyq.vercel.app/", "pyq", "2021/2026", "Searchable previous-year question papers by course."),
        (None, "SRM Notes Hub (GitHub)", "SRM Notes Hub", "https://github.com/Marzykun/srm-notes", "notes", "2021", "Community-maintained open B.Tech notes repository."),
        (None, "SRM KTR PYQs Archive (GitHub)", "SRM KTR PYQs", "https://github.com/pulkitshringi/SRM-KTR-PYQS", "pyq", "2021", "Historical Kattankulathur examination question papers."),
        (None, "SRM Central Library", "SRM Central Library", "https://library.srmist.edu.in/", "library", "All", "Official SRMIST Central Library portal and OPAC."),
        (None, "SRM PYQ API (Live REST Service)", "SRM PYQ API", "https://srm-pyq-api.vercel.app/", "pyq", "All", "Documented REST API backed by srm-pyq-api.onrender.com."),
        (None, "SRM PYQ Explorer", "SRM PYQ Explorer", "https://srm-pyq-explorer.vercel.app/", "pyq", "All", "Web explorer for browsing indexed SRM PYQ courses and papers."),
    ]
    part1.append("\n-- Verified Study Resources (Phase 5)")
    sr_vals = [
        f"({sql_str(cc)}, {sql_str(t)}, {sql_str(p)}, {sql_str(u)}, {sql_str(rt)}, {sql_str(reg)}, {sql_str(desc)})"
        for cc, t, p, u, rt, reg, desc in resources
    ]
    part1.append(
        "insert into public.study_resources (course_code, title, platform, url, resource_type, regulation, description) values\n"
        + ",\n".join(sr_vals)
        + "\non conflict (url) do nothing;"
    )

    (OUT / "01_calendar_slots_sources.sql").write_text("\n".join(part1), encoding="utf-8")

    # 2. Curriculum rows (1091) in 2 clean batches
    curr_rows = supp.get("curriculum_plan_rows", [])
    curr_vals = []
    for i, r in enumerate(curr_rows):
        data = r.get("data", r)
        scope = r.get("scope", {})
        spec = scope.get("specialization") or data.get("specialization") or scope.get("department") or "B.Tech"
        sem = scope.get("semester") or data.get("semester")
        sem_i = int(str(sem)) if sem is not None and str(sem).isdigit() else None
        cc = data.get("course_code") or None
        title = data.get("title") or data.get("course_title") or data.get("requirement") or cc or f"Curriculum Row {i+1}"
        ctype = data.get("course_type") or data.get("type") or None
        cred = data.get("credits")
        cred_sql = str(float(cred)) if isinstance(cred, (int, float)) or (isinstance(cred, str) and re.fullmatch(r"\d+(\.\d+)?", cred)) else "NULL"
        cat = data.get("category") or data.get("bucket") or None
        src_url = (r.get("sources") or [{}])[0].get("url") or data.get("source_url")
        rk = sha(f"{spec}|{sem_i}|{cc}|{title}|{cat}|{i}")
        curr_vals.append(
            f"({sql_str(rk)}, {sql_str(scope.get('regulation','2026'))}, 'B.Tech', {sql_str(spec)}, "
            f"{sem_i if sem_i is not None else 'NULL'}, {sql_str(cc)}, {sql_str(title[:240])}, {sql_str(ctype)}, {cred_sql}, {sql_str(cat)}, {sql_str(src_url)})"
        )
    mid = len(curr_vals) // 2
    for idx, sl in enumerate([curr_vals[:mid], curr_vals[mid:]], 1):
        if sl:
            (OUT / f"02_curriculum_part{idx}.sql").write_text(
                "insert into public.curriculum_rows (row_key, regulation, program, specialization, semester, course_code, course_title, course_type, credits, category, source_url) values\n"
                + ",\n".join(sl)
                + "\non conflict (row_key) do nothing;",
                encoding="utf-8",
            )

    # 3. Historical campus rooms (342)
    room_rows = supp.get("historical_room_inventory", [])
    rm_vals = []
    for i, r in enumerate(room_rows):
        data = r.get("data", r)
        bldg = data.get("building") or data.get("block") or None
        flr = data.get("floor") or None
        code = data.get("room_code") or data.get("room") or data.get("name") or f"ROOM-{i+1}"
        rtype = data.get("room_type") or data.get("type") or None
        cap = data.get("capacity") or data.get("seats")
        cap_sql = str(int(cap)) if isinstance(cap, (int, float)) or (isinstance(cap, str) and cap.isdigit()) else "NULL"
        src = (r.get("sources") or [{}])[0].get("url") or "https://webstor.srmist.edu.in/web_assets/downloads/2021/ktr-campus-building-area-details.pdf"
        rk = sha(f"{bldg}|{flr}|{code}|{i}")
        rm_vals.append(
            f"({sql_str(rk)}, {sql_str(bldg)}, {sql_str(flr)}, {sql_str(str(code)[:120])}, {sql_str(rtype)}, {cap_sql}, {sql_str(json.dumps(data)[:300])}, {sql_str(src)}, 'historical_reference')"
        )
    if rm_vals:
        (OUT / "03_campus_rooms.sql").write_text(
            "insert into public.campus_rooms (room_key, building, floor, room_code, room_type, capacity, notes, source_url, status) values\n"
            + ",\n".join(rm_vals)
            + "\non conflict (room_key) do nothing;",
            encoding="utf-8",
        )

    # 4. Initial Knowledge Chunks with 384-dim pgvector embeddings for immediate RAG
    chunks = []
    # Milestones & holidays from calendar
    for r in ktr_rows:
        if r["event"].strip() or r["status"] == "holiday":
            title = f"SRM KTR {r['date']} ({r['weekday']}, {r['term']})"
            body = f"Date: {r['date']} ({r['weekday']}). Term: {r['term']}. Status: {r['status']}. Day Order: {r['day_order'] or 'None'}. Event: {r['event'].strip() or 'Regular academic day'}."
            chunks.append(("academic_calendar", r["date"], r["source_url"], title, body, {"term": r["term"], "date": r["date"], "day_order": r["day_order"] or None}))

    # Summary chunk per term
    odd_dos = sum(1 for r in ktr_rows if r["term"] == "2026-27-odd" and r["day_order"].strip())
    even_dos = sum(1 for r in ktr_rows if r["term"] == "2026-27-even" and r["day_order"].strip())
    chunks.append((
        "academic_summary", "summary-2026-27",
        "https://academia.srmist.edu.in/srm_university/academia-academic-services/page/Academic_Planner_2026_27_EVEN",
        "SRMIST KTR B.Tech 2026-27 Academic Year Overview",
        f"Verified College of Engineering and Technology KTR calendar covers 2026-27-odd (184 dates, {odd_dos} day-order dates) and 2026-27-even (181 dates, {even_dos} day-order dates). "
        "Even semester enrolment is 2027-01-06, classes commence 2027-01-07, and last working day for B.Tech I-IV is 2027-05-05. Reconciled against uploaded gocal_rows.csv (7 day-order diffs, 5 event diffs resolved to newer official Academia CSV).",
        {"campus": "KTR", "terms": ["2026-27-odd", "2026-27-even"]},
    ))

    # Study resource chunks
    for cc, t, p, u, rt, reg, desc in resources:
        chunks.append(("study_resource", sha(u), u, f"{p}: {t}", f"Platform: {p}. Type: {rt}. Regulation: {reg}. {desc} Link: {u}", {"platform": p, "resource_type": rt}))

    # Reconciliation summary chunk
    chunks.append((
        "reconciliation", "gocal-vs-academia-2026-27", "local://D:/gocal_rows.csv",
        "Reconciliation: KTR Official Academic Calendar vs gocal_rows.csv",
        f"Reconciled 365 dates between verified official Academia CSV and uploaded gocal_rows.csv. Found {len(diff_vals)} field differences. Canonical official Academia values take precedence on 2026-10-24, 2026-12-08..11, 2026-12-14..15 day orders, 2026-11-09 holiday, and 2027-01-06/07 & 2027-05-05 cohort scope.",
        {"diffs": len(diff_vals)},
    ))

    kc_vals = []
    for st, sid, surl, title, body, meta in chunks:
        chash = sha(f"{st}|{sid}|{body}")
        emb = embed_text(f"{title} {body}")
        kc_vals.append(
            f"({sql_str(st)}, {sql_str(sid)}, {sql_str(surl)}, {sql_str(title)}, {sql_str(body)}, "
            f"{sql_json(meta)}, {sql_str(chash)}, 'public', NULL, {emb})"
        )
    (OUT / "04_knowledge_chunks.sql").write_text(
        "insert into public.knowledge_chunks (source_type, source_id, source_url, title, content, metadata, content_hash, visibility, owner_id, embedding) values\n"
        + ",\n".join(kc_vals)
        + "\non conflict (content_hash) do nothing;",
        encoding="utf-8",
    )

    print(f"Generated seed files in {OUT}:")
    for p in sorted(OUT.glob("*.sql")):
        print(f"  {p.name}: {p.stat().st_size:,} bytes")
    print(f"Summary: calendar={len(cal_vals)}, diffs={len(diff_vals)}, batch_slots={len(slot_vals)}, curriculum={len(curr_vals)}, rooms={len(rm_vals)}, chunks={len(kc_vals)}")


if __name__ == "__main__":
    main()
