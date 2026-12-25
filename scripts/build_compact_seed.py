import csv, datetime, hashlib, json
from pathlib import Path

ROOT = Path(r"d:\SRM Calendly")
OUT = ROOT / "supabase" / "seed"
KTR_CSV = Path(r"D:\SRM ADM DATA\reports\KTR BTech academic calendar.csv")
GOCAL_CSV = Path(r"D:\gocal_rows.csv")
FEED_JSON = Path(r"D:\SRM ADM DATA\reports\KTR BTech schedule feed.json")
SUPP_JSON = Path(r"D:\SRM ADM DATA\reports\KTR public academic data supplement.json")

feed = json.loads(FEED_JSON.read_text(encoding="utf-8"))
supp = json.loads(SUPP_JSON.read_text(encoding="utf-8"))

with KTR_CSV.open(encoding="utf-8-sig") as f:
    ktr_rows = list(csv.DictReader(f))
ktr_by_date = {r["date"]: r for r in ktr_rows}

with GOCAL_CSV.open(encoding="utf-8-sig") as f:
    gocal_rows = list(csv.DictReader(f))
gocal_by_date = {}
for r in gocal_rows:
    dt = datetime.datetime.strptime(f"{r['date']} {r['month']}", "%d %b '%y").strftime("%Y-%m-%d")
    gocal_by_date[dt] = r

# Compact calendar JSON
cal_compact = [
    [r["date"], r["weekday"], 0 if r["term"] == "2026-27-odd" else 1,
     int(r["day_order"]) if r["day_order"].strip().isdigit() else None,
     r["status"], r["event"].strip()]
    for r in ktr_rows
]
# Compact diffs
diffs = []
for dt in sorted(set(ktr_by_date) & set(gocal_by_date)):
    k_do = ktr_by_date[dt]["day_order"].strip() or "-"
    g_do = gocal_by_date[dt]["order"].strip() or "-"
    if k_do != g_do:
        diffs.append([dt, "day_order", k_do, g_do])
    k_ev = " ".join((ktr_by_date[dt]["event"] or "").split())
    g_ev = " ".join((gocal_by_date[dt]["event"] or "").split())
    if k_ev != g_ev:
        diffs.append([dt, "event_title", k_ev, g_ev])

# Compact slots
slots_compact = [
    [int(x["scope"]["batch"]), int(x["data"]["day_order"]), int(x["data"]["period"]),
     x["data"]["start_time"], x["data"]["end_time"], x["data"]["slots"]]
    for x in feed["batch_slot_templates"]
]

# Compact curriculum (export full JSON for web/shared bundled verified fallback too!)
curr_compact = [
    [r["scope"].get("programme_title", "B.Tech"), r["data"].get("semester"),
     r["data"].get("course_code"), r["data"].get("title", ""), r["data"].get("entry_type"),
     r["data"].get("credits"), r["data"].get("source_url", "")]
    for r in supp["curriculum_plan_rows"]
]

# Compact rooms
rooms_compact = [
    [r["data"].get("room_as_printed", ""), r["data"].get("building_group", ""),
     r["data"].get("seating_capacity_as_published"), r["data"].get("room_area_sqft")]
    for r in supp["historical_room_inventory"]
]

# Also write verified JSON bundle directly into packages/shared/data/ so tests & deterministic engine have offline verified calendar
data_dir = ROOT / "packages" / "shared" / "data"
data_dir.mkdir(parents=True, exist_ok=True)
(data_dir / "srm_calendar_2026_27.json").write_text(json.dumps({
    "timezone": "Asia/Kolkata",
    "campus": "KTR",
    "verified_at": "2026-12-25T03:50:55+00:00",
    "calendar_days": [
        {"date": r["date"], "weekday": r["weekday"], "term": r["term"],
         "day_order": int(r["day_order"]) if r["day_order"].strip().isdigit() else None,
         "status": r["status"], "event_title": r["event"].strip() or None}
        for r in ktr_rows
    ],
    "batch_slot_templates": [
        {"batch": int(x["scope"]["batch"]), "day_order": int(x["data"]["day_order"]),
         "period": int(x["data"]["period"]), "start_time": x["data"]["start_time"],
         "end_time": x["data"]["end_time"], "slots": x["data"]["slots"]}
        for x in feed["batch_slot_templates"]
    ],
    "reconciliation_diffs": [
        {"date": d[0], "field": d[1], "canonical": d[2], "secondary": d[3]} for d in diffs
    ],
    "sources": list(feed["source_catalog"].keys()),
}, separators=(",", ":")), encoding="utf-8")

# Write compact SQL payloads
def q(s):
    return s.replace("'", "''")

cal_sql_rows = []
for dt, wd, tm, do, st, ev in cal_compact:
    term = "2026-27-odd" if tm == 0 else "2026-27-even"
    sid = "ktr-engineering-planner-2026-27-odd" if tm == 0 else "ktr-engineering-planner-2026-27-even"
    url = f"https://academia.srmist.edu.in/srm_university/academia-academic-services/page/Academic_Planner_{'2026_27_ODD' if tm == 0 else '2026_27_EVEN'}"
    cal_sql_rows.append(f"('cal-{dt}','{dt}'::date,'{wd}','{term}',{do if do is not None else 'null'},'{st}',{repr(ev) if False else ('null' if not ev else chr(39)+q(ev)+chr(39))},'{sid}','{url}')")

print("cal_compact json bytes:", len(json.dumps(cal_compact, separators=(",", ":"))))
print("slots_compact json bytes:", len(json.dumps(slots_compact, separators=(",", ":"))))
print("diffs count:", len(diffs))
print("curr count:", len(curr_compact), "json bytes:", len(json.dumps(curr_compact, separators=(",", ":"))))
print("rooms count:", len(rooms_compact), "json bytes:", len(json.dumps(rooms_compact, separators=(",", ":"))))
print("shared json bytes:", (data_dir / "srm_calendar_2026_27.json").stat().st_size)

# Write compact SQL scripts to inspect / execute
(OUT / "srm_diffs.sql").write_text(json.dumps(diffs, indent=2), encoding="utf-8")
(OUT / "srm_cal_only.json").write_text(json.dumps(cal_compact, separators=(",", ":")), encoding="utf-8")
(OUT / "srm_slots_only.json").write_text(json.dumps(slots_compact, separators=(",", ":")), encoding="utf-8")
(OUT / "srm_curr_only.json").write_text(json.dumps(curr_compact, separators=(",", ":")), encoding="utf-8")
(OUT / "srm_rooms_only.json").write_text(json.dumps(rooms_compact, separators=(",", ":")), encoding="utf-8")
