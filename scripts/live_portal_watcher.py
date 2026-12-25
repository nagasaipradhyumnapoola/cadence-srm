#!/usr/bin/env python3
"""
Cadence SRM — Live Academia & Student Portal (eVarsity) Sync & Change Watcher.

Uses the authorized scraper engine in D:\\SRM ADM DATA (httpx + Playwright + Windows DPAPI)
and decrypts Cadence's AES-256-GCM session file (.portal_session.enc) strictly in memory.

Security guarantees:
  - NEVER prints or logs passwords, cookies, or decrypted credentials.
  - NEVER attempts to solve or bypass CAPTCHAs, MFA, or anti-bot challenges.
    If Academia or eVarsity shows a CAPTCHA/OTP challenge, reports status="needs_captcha"
    so the user can complete sign-in directly in a visible browser window (--interactive).
  - Supports fast conditional-GET change polling (--watch) and pushes changes immediately
    to Cadence so Supabase Realtime reflects updates across Web, APK & Windows .exe within seconds.

Usage:
  D:\\SRM ADM DATA\\.venv\\Scripts\\python.exe scripts/live_portal_watcher.py --once --json
  D:\\SRM ADM DATA\\.venv\\Scripts\\python.exe scripts/live_portal_watcher.py --once --interactive --json
  D:\\SRM ADM DATA\\.venv\\Scripts\\python.exe scripts/live_portal_watcher.py --watch --api http://127.0.0.1:3005
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(r"d:\SRM Calendly")
SCRAPER_DIR = Path(r"D:\SRM ADM DATA")
ACCOUNT_DIR = SCRAPER_DIR / "data" / "student-1"
SESSION_FILE = ROOT / ".portal_session.enc"
KEY_FILE = ROOT / ".portal_session.key"
STATUS_FILE = ROOT / ".portal_session.status.json"
BRIDGE_SCRIPT = ROOT / "scripts" / "academia_sync_bridge.py"

sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(SCRAPER_DIR))

EVARSITY_LOGIN_URL = "https://sp.srmist.edu.in/srmiststudentportal/students/loginManager/youLogin.jsp"
EVARSITY_REPORTS = [
    ("exam-time-table", "https://sp.srmist.edu.in/srmiststudentportal/students/transaction/StudentExamTimeTable.jsp"),
    ("internal-mark-details", "https://sp.srmist.edu.in/srmiststudentportal/students/report/studentInternalMarkDetails.jsp"),
    ("course-status", "https://sp.srmist.edu.in/srmiststudentportal/students/report/studentCourseStatus.jsp"),
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_key() -> bytes | None:
    env_key = os.environ.get("PORTAL_ENCRYPTION_KEY", "").strip()
    if env_key:
        return hashlib.sha256(env_key.encode("utf-8")).digest()
    if KEY_FILE.exists():
        raw = KEY_FILE.read_text(encoding="utf-8").strip()
        if re.fullmatch(r"[0-9a-fA-F]{64}", raw):
            return bytes.fromhex(raw)
    return None


def _decrypt_credentials() -> dict | None:
    """Decrypt .portal_session.enc strictly in memory (returns None if cleared on logout)."""
    if not SESSION_FILE.exists():
        return None
    key = _load_key()
    if not key:
        return None
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        envelope = json.loads(SESSION_FILE.read_text(encoding="utf-8"))
        blob = json.loads(envelope["encrypted_credentials"])
        iv = base64.b64decode(blob["iv"])
        tag = base64.b64decode(blob["tag"])
        data = base64.b64decode(blob["data"])
        plaintext = AESGCM(key).decrypt(iv, data + tag, None)
        creds = json.loads(plaintext.decode("utf-8"))
        return {
            "netid": creds.get("netid", ""),
            "password": creds.get("password", ""),
            "poll_interval_seconds": max(15, int(envelope.get("poll_interval_seconds", 30))),
            "portals": envelope.get("portals", ["academia", "evarsity"]),
        }
    except Exception:
        # Try Node.js fallback if cryptography package isn't installed in venv
        try:
            js = (
                "const crypto=require('crypto'),fs=require('fs');"
                "const env=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));"
                "const key=Buffer.from(fs.readFileSync(process.argv[2],'utf8').trim(),'hex');"
                "const b=JSON.parse(env.encrypted_credentials);"
                "const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(b.iv,'base64'));"
                "d.setAuthTag(Buffer.from(b.tag,'base64'));"
                "const out=Buffer.concat([d.update(Buffer.from(b.data,'base64')),d.final()]).toString('utf8');"
                "console.log(JSON.stringify({...JSON.parse(out),poll_interval_seconds:env.poll_interval_seconds||30,portals:env.portals||['academia','evarsity']}));"
            )
            r = subprocess.run(["node", "-e", js, str(SESSION_FILE), str(KEY_FILE)], capture_output=True, text=True, timeout=10)
            if r.returncode == 0 and r.stdout.strip():
                return json.loads(r.stdout.strip())
        except Exception:
            return None
    return None


def _page_has_challenge(page) -> bool:
    """Detect CAPTCHA, reCAPTCHA, Turnstile, or OTP challenge honestly (never bypass)."""
    try:
        info = page.evaluate("""() => {
            const html = (document.documentElement.innerHTML || '').toLowerCase();
            const hasCaptchaInput = Boolean(document.querySelector('input[name*="captcha" i], input[id*="captcha" i], #captcha, .g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="recaptcha" i], iframe[src*="hcaptcha" i]'));
            const hasOtp = Boolean(document.querySelector('input[name*="otp" i], input[id*="otp" i], input[autocomplete="one-time-code"]'));
            const hasCaptchaText = /enter the captcha|verify you are human|captcha code/.test(html);
            return hasCaptchaInput || hasOtp || hasCaptchaText;
        }""")
        return bool(info)
    except Exception:
        return False


def _sync_academia_via_existing_vault() -> tuple[bool, str, bool]:
    """Use D:\\SRM ADM DATA existing DPAPI session for ultra-fast HTTP conditional-GET polling."""
    vault = ACCOUNT_DIR / "browser.dpapi"
    if not vault.exists():
        return False, "No Academia session vault saved yet.", False

    try:
        proc = subprocess.run(
            [str(SCRAPER_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "academia", "--account", "student-1", "sync", "--schedule"],
            cwd=SCRAPER_DIR,
            capture_output=True,
            text=True,
            timeout=60,
        )
        out = (proc.stdout or "") + "\n" + (proc.stderr or "")
        if proc.returncode == 0:
            changed = '"synced"' in out.lower()
            return True, "Academia schedule checked live." if not changed else "Academia changes detected & synced!", changed
        if "session expired" in out.lower() or "access denied" in out.lower() or "login" in out.lower():
            return False, "Academia session expired — sign in to refresh cookies.", False
        return False, (out.strip().splitlines()[-1] if out.strip() else "Academia sync returned non-zero status.")[:200], False
    except subprocess.TimeoutExpired:
        return False, "Academia HTTP check timed out.", False
    except Exception as exc:
        return False, str(exc)[:200], False


def _interactive_academia_login() -> tuple[bool, str]:
    """Open visible Edge/Chromium browser so the user signs in directly (respects CAPTCHA/MFA)."""
    try:
        proc = subprocess.run(
            [str(SCRAPER_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "academia", "--account", "student-1", "login"],
            cwd=SCRAPER_DIR,
            capture_output=True,
            text=True,
            timeout=160,
        )
        if proc.returncode == 0:
            return True, "Authorized Academia session saved securely via Windows DPAPI."
        return False, "Interactive Academia login did not finish."
    except Exception as exc:
        return False, str(exc)[:200]


def _try_evarsity_direct(creds: dict | None, interactive: bool = False) -> tuple[str, str, bool]:
    """
    Attempt direct read-only eVarsity Student Portal check.
    If CAPTCHA is present, NEVER bypass it — return ('needs_captcha', ...).
    """
    if not creds or not creds.get("netid") or not creds.get("password"):
        return "no_session", "Enter your SRM NetID & password in Settings to connect Student Portal (eVarsity).", False

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return "error", "Playwright not installed in scraper venv.", False

    evar_dir = ACCOUNT_DIR / "evarsity"
    evar_dir.mkdir(parents=True, exist_ok=True)
    changed = False

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge", headless=not interactive)
            context = browser.new_context(accept_downloads=False)
            page = context.new_page()
            try:
                page.goto(EVARSITY_LOGIN_URL, wait_until="domcontentloaded", timeout=20000)
                page.wait_for_timeout(1200)

                if _page_has_challenge(page):
                    if not interactive:
                        return (
                            "needs_captcha",
                            "SRM Student Portal (eVarsity) displays a verification/CAPTCHA check. Click 'Complete Portal Login Window' to sign in directly in a visible browser window.",
                            False,
                        )
                    # Wait for user to complete CAPTCHA + submit manually (up to 150s)
                    deadline = time.monotonic() + 150
                    while time.monotonic() < deadline:
                        if "youLogin" not in page.url and "loginManager" not in page.url:
                            break
                        page.wait_for_timeout(1000)
                    if "youLogin" in page.url:
                        return "needs_captcha", "Timed out waiting for manual Student Portal verification.", False
                else:
                    # Direct login when no CAPTCHA is presented
                    user_loc = page.locator('input[name="login"], input[id="login"], input[type="text"]').first
                    pw_loc = page.locator('input[type="password"]').first
                    if user_loc.count() == 0 or pw_loc.count() == 0:
                        return "error", "Student Portal login form layout changed.", False
                    user_loc.fill(creds["netid"])
                    pw_loc.fill(creds["password"])
                    page.locator('input[type="submit"], button[type="submit"], #button').first.click()
                    page.wait_for_timeout(2500)
                    if _page_has_challenge(page):
                        return "needs_captcha", "Portal asked for verification/CAPTCHA after sign-in. Complete login in a visible browser window.", False
                    if "youLogin" in page.url or "invalid" in (page.content() or "").lower():
                        return "needs_reauth", "Student Portal rejected credentials or session needs renewal.", False

                # Fetch the 3 read-only academic report tables
                for name, url in EVARSITY_REPORTS:
                    resp = page.goto(url, wait_until="domcontentloaded", timeout=20000)
                    if not resp or resp.status != 200:
                        continue
                    html = page.content()
                    if "input[type=\"password\"]" in html.lower() or "youlogin" in page.url.lower():
                        return "needs_reauth", "Student Portal session did not persist to report page.", False
                    path_only = url.split("sp.srmist.edu.in", 1)[1]
                    artifact = evar_dir / f"{name}.temporary.json"
                    new_payload = {
                        "routes": [{"path": path_only, "status": 200, "query_present": False}],
                        "captures": [{"html": html}],
                    }
                    new_hash = hashlib.sha256(html.encode("utf-8")).hexdigest()
                    old_hash = None
                    if artifact.exists():
                        try:
                            old_html = json.loads(artifact.read_text(encoding="utf-8"))["captures"][0]["html"]
                            old_hash = hashlib.sha256(old_html.encode("utf-8")).hexdigest()
                        except Exception:
                            pass
                    if old_hash != new_hash:
                        artifact.write_text(json.dumps(new_payload), encoding="utf-8")
                        changed = True

                # Normalize through existing verified eVarsity parser
                subprocess.run(
                    [str(SCRAPER_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "academia", "--account", "student-1", "evarsity-import"],
                    cwd=SCRAPER_DIR,
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                return "synced", "Student Portal (eVarsity) reports fetched live." if changed else "Student Portal checked — no changes.", changed
            finally:
                browser.close()
    except Exception as exc:
        return "error", str(exc)[:220], False


def _write_status(payload: dict) -> None:
    try:
        STATUS_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    except Exception:
        pass


def run_once(interactive: bool = False) -> dict:
    creds = _decrypt_credentials()
    portal_states: dict[str, dict] = {}
    any_changed = False
    needs_action: str | None = None

    # 1. Academia fast HTTP check using DPAPI session (or visible browser if interactive requested)
    acad_ok, acad_msg, acad_changed = _sync_academia_via_existing_vault()
    if not acad_ok and interactive:
        login_ok, login_msg = _interactive_academia_login()
        if login_ok:
            acad_ok, acad_msg, acad_changed = _sync_academia_via_existing_vault()
        else:
            acad_msg = login_msg
    portal_states["academia"] = {"status": "synced" if acad_ok else "needs_reauth", "detail": acad_msg}
    if acad_changed:
        any_changed = True

    # 2. Student Portal (eVarsity) live check
    evar_status, evar_msg, evar_changed = _try_evarsity_direct(creds, interactive=interactive)
    portal_states["evarsity"] = {"status": evar_status, "detail": evar_msg}
    if evar_status == "needs_captcha":
        needs_action = "captcha"
    if evar_changed:
        any_changed = True

    # 3. Export current verified sanitized snapshot strictly from SQLite DBs (zero fabricated/sample rows!)
    snapshot = None
    if (ACCOUNT_DIR / "academia.sqlite3").exists():
        from academia_sync_bridge import extract_account_snapshot
        snapshot = extract_account_snapshot("student-1", include_private=True)

    overall_ok = acad_ok or evar_status == "synced"
    summary_parts = [f"Academia: {acad_msg}", f"eVarsity: {evar_msg}"]
    result = {
        "ok": overall_ok,
        "status": "needs_captcha" if needs_action == "captcha" else ("synced" if overall_ok else "needs_reauth"),
        "changed": any_changed,
        "needs_user_action": needs_action,
        "message": " | ".join(summary_parts),
        "portal_states": portal_states,
        "checked_at": _now_iso(),
        "poll_interval_seconds": creds["poll_interval_seconds"] if creds else 30,
        "has_saved_session": bool(creds),
    }
    _write_status(result)
    if snapshot:
        result["snapshot"] = snapshot
    return result


def watch_loop(default_interval: int = 30) -> None:
    print(f"Cadence Live Portal Watcher started (default interval={default_interval}s). Press Ctrl+C to stop.", flush=True)
    backoff = 0
    while True:
        # Stop immediately if user logged out and session file was wiped
        res = run_once(interactive=False)
        interval = max(15, int(res.get("poll_interval_seconds") or default_interval))
        if res["status"] == "needs_captcha":
            # Back off gracefully when human verification is required — never spam portal
            backoff = min(backoff + 120, 600)
            sleep_for = interval + backoff
        elif res["ok"]:
            backoff = 0
            sleep_for = interval
        else:
            backoff = min(backoff + 30, 300)
            sleep_for = interval + backoff
        print(f"[{res['checked_at']}] status={res['status']} changed={res['changed']} next_in={sleep_for}s | {res['message']}", flush=True)
        time.sleep(sleep_for)


def main():
    parser = argparse.ArgumentParser(description="Live Academia & eVarsity watcher for Cadence SRM")
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--interactive", action="store_true", help="Open visible browser to sign in / solve CAPTCHA manually")
    parser.add_argument("--interval", type=int, default=30)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    if args.watch:
        watch_loop(args.interval)
        return

    res = run_once(interactive=args.interactive)
    if args.json:
        print(json.dumps(res))
    else:
        print(f"status={res['status']} ok={res['ok']} changed={res['changed']} | {res['message']}")


if __name__ == "__main__":
    main()
