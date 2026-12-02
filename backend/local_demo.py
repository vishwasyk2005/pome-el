"""Local demo adapter for systems that cannot install the full API dependencies."""
from argparse import ArgumentParser
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from errno import EADDRINUSE
from hashlib import sha256
from hmac import compare_digest
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4
import csv
import io
import json
import secrets
import sqlite3
import time
import webbrowser

from adlab.demo import synthetic_records
from adlab.protocol import CONDITIONS, CONTEXT_ITEMS, ITEMS, PRODUCTS, randomized_block, scale_scores, summarize_events

ROOT = Path(__file__).resolve().parents[1]
RUN = ROOT / "data" / "offline-demo"
DIST = ROOT / "frontend" / "dist"
ASSETS = ROOT / "assets"

PRODUCT = {p["id"]: p for p in PRODUCTS}
DATABASE = RUN / "demo.sqlite"
KEY_FILE = RUN / "researcher-password.txt"
RUN.mkdir(parents=True, exist_ok=True)
if not KEY_FILE.exists():
    KEY_FILE.write_text(secrets.token_urlsafe(18), encoding="utf-8")
PASSWORD = KEY_FILE.read_text(encoding="utf-8").strip()
LOGINS = {}
SYNTHETIC = synthetic_records()
MINIMUM = 60
PORT = 8000


class Problem(Exception):
    def __init__(self, code, detail):
        self.code, self.detail = code, detail


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def db_connect():
    return sqlite3.connect(DATABASE, timeout=5)


with closing(db_connect()) as db, db:
    db.executescript("""CREATE TABLE IF NOT EXISTS sessions (key_hash TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS allocation (id INTEGER PRIMARY KEY CHECK(id = 1), available TEXT NOT NULL);""")


def session(db, key_hash):
    row = db.execute("SELECT data FROM sessions WHERE key_hash = ?", (key_hash,)).fetchone()
    return json.loads(row[0]) if row else None


def save(db, key_hash, person):
    db.execute("INSERT INTO sessions VALUES (?, ?) ON CONFLICT(key_hash) DO UPDATE SET data=excluded.data",
               (key_hash, json.dumps(person)))


def state(person):
    def ad(item, condition=False):
        name = item["ad_id"]
        return {**PRODUCT[name], "image": f"/study-assets/products/{name}.jpg",
                "exposure_id": item["exposure_id"], "position": item["position"],
                **({"condition": item["condition"]} if condition else {})}
    if person.get("completed"):
        return {"mode": "demo", "stage": "complete"}
    pending = next((a for a in person["ads"] if "rating" not in a), None)
    if pending:
        return {"mode": "demo", "stage": "ad", "ad": ad(pending, True)}
    return {"mode": "demo", "stage": "awareness", "ads": [ad(a) for a in person["ads"]]}


def data_records(db, mode):
    if mode == "synthetic":
        return SYNTHETIC, [{"id": r["participant_id"], "status": "complete", "created": r["at"]}
                           for r in SYNTHETIC if r["position"] == 1], SYNTHETIC
    if mode == "research":
        return [], [], []
    people = [json.loads(raw) for (raw,) in db.execute("SELECT data FROM sessions")]
    rows, balance = [], []
    for person in people:
        for item in person["ads"]:
            exposure = {k: v for k, v in item.items() if k not in {"rating", "awareness", "events"}}
            exposure["participant_id"] = person["id"]
            balance.append(exposure)
            if person.get("completed"):
                reported = item["awareness"]
                rows.append({
                    **exposure, **item["rating"], **reported, "dataset": mode, "ai_familiarity": person["ai_familiarity"],
                    "category": PRODUCT[item["ad_id"]]["category"],
                    "previous_condition": person["ads"][0]["condition"] if item["position"] == 2 else None,
                    "recognized_disclosure": reported["noticed"] == "yes" and reported["recognition"] == "ai",
                })
    return rows, [{"id": p["id"], "status": "complete" if p.get("completed") else "active",
                   "created": p["created"]} for p in people], balance


def overview(rows):
    def avg(field):
        xs = [r[field] for r in rows if r.get(field) is not None]
        return round(sum(xs) / len(xs), 6) if xs else None
    return {"n": len(rows), "trust": avg("trust"), "authenticity": avg("authenticity"),
            "purchase": avg("purchase"), "recognized": avg("recognized_disclosure"),
            "menu_rate": avg("menu_opened"), "buy_rate": avg("buy_clicked"), "active_ms": avg("active_view_ms")}


def dashboard(rows, people, assignments, query):
    def matches(row):
        return (all(not query.get(k) or str(row[k]) == query[k][0]
                    for k in ("condition", "category", "position"))
                and (not query.get("date_from") or row["at"][:10] >= query["date_from"][0])
                and (not query.get("date_to") or row["at"][:10] <= query["date_to"][0]))
    selected = [row for row in rows if matches(row)]
    cells = Counter((a["ad_id"], a["position"], a["condition"]) for a in assignments)
    orders = {}
    for a in assignments:
        orders.setdefault(a["participant_id"], {})[a["position"]] = a["condition"]
    pairs = Counter((o.get(1), o.get(2)) for o in orders.values())
    completed = sum(p["status"] == "complete" for p in people)
    return {"totals": {"participants": len(people), "completed": completed, "exposures": len(rows),
                       "completion_rate": completed / len(people) if people else None},
            "filtered": overview(selected), "rows": selected, "participants": people, "minimum": MINIMUM,
            "by_condition": [{"condition": c, **overview([r for r in selected if r["condition"] == c])} for c in CONDITIONS],
            "balance": {"pairs": [{"pair": f"{a} → {b}", "assignments": pairs[a, b]}
                                  for a in CONDITIONS for b in CONDITIONS if a != b],
                        "cells": [{"ad_id": ad, "position": p, "condition": c, "assignments": cells[ad, p, c]}
                                  for ad in PRODUCT for p in (1, 2) for c in CONDITIONS]}}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST, **kwargs)

    def translate_path(self, path):
        clean = urlsplit(path).path
        if clean.startswith("/study-assets/"):
            relative = clean.removeprefix("/study-assets/")
            candidate = (ASSETS / relative).resolve()
            return str(candidate) if ASSETS in candidate.parents else str(ASSETS / ".missing")
        return super().translate_path(path)

    def send_bytes(self, body, content_type, code=200, headers=None):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, data, code=200, headers=None):
        self.send_bytes(json.dumps(data, ensure_ascii=False).encode("utf-8"), "application/json", code, headers)

    def load_json(self):
        size = int(self.headers.get("Content-Length", "0"))
        if size > 300_000:
            raise Problem(413, "This request is too large.")
        body = json.loads(self.rfile.read(size)) if size else {}
        if not isinstance(body, dict):
            raise Problem(422, "Expected a JSON object.")
        return body

    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/"):
            self.api()
        elif path in ("/", "/index.html"):
            page = (DIST / "index.html").read_text(encoding="utf-8").replace(
                '<body>', '<body><div role="status" style="padding:6px 12px;text-align:center;'
                'background:#eeebff;color:#372899;font:600 13px system-ui">'
                'Local demo · Study responses use a separate demo database.</div>')
            self.send_bytes(page.encode("utf-8"), "text/html; charset=utf-8")
        else:
            super().do_GET()

    def do_POST(self):
        self.api()

    def do_DELETE(self):
        self.api()

    def api(self):
        try:
            origin = self.headers.get("Origin")
            if origin and origin not in {f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}"}:
                raise Problem(403, "Open the demo directly on localhost.")
            path = urlsplit(self.path)
            body = self.load_json() if self.command == "POST" else {}
            with closing(db_connect()) as db, db:
                if path.path.startswith("/api/study/") and self.command in {"POST", "DELETE"}:
                    db.execute("BEGIN IMMEDIATE")
                result = self.handle_api(db, path.path, parse_qs(path.query), body)
            if result is not None:
                self.send_json(result)
        except Problem as exc:
            self.send_json({"detail": exc.detail}, exc.code)
        except (ValueError, TypeError, KeyError, AttributeError):
            self.send_json({"detail": "This request contains missing or invalid values."}, 422)
        except sqlite3.Error:
            self.send_json({"detail": "The demo database could not save this request."}, 500)

    def handle_api(self, db, path, query, body):
        if path == "/api/protocol" and self.command == "GET":
            return {"protocol": "adlab-1.0-local-demo", "age": [18, 29], "items": ITEMS,
                    "context": CONTEXT_ITEMS, "categories": [p["category"] for p in PRODUCTS]}
        if path.startswith("/api/study/"):
            return self.study(db, path.removeprefix("/api/study/"), body)
        if path.startswith("/api/research/"):
            return self.research(db, path.removeprefix("/api/research/"), query, body)
        raise Problem(404, "This page is unavailable in the local demo.")

    def study(self, db, route, body):
        key = body.get("session_key") if route == "enroll" else self.headers.get("X-Study-Key", "")
        if not isinstance(key, str) or len(key) != 64 or any(c not in "0123456789abcdef" for c in key):
            raise Problem(401, "A valid participant code is required.")
        key_hash = sha256(key.encode()).hexdigest()
        person = session(db, key_hash)
        if route == "enroll" and self.command == "POST":
            if body.get("mode") != "demo":
                raise Problem(503, "Choose Demo to use this local preview. Research enrollment requires the full backend.")
            if body.get("consent") is not True:
                raise Problem(422, "Consent is required to start this demo.")
            if not person:
                saved = db.execute("SELECT available FROM allocation WHERE id=1").fetchone()
                available = json.loads(saved[0]) if saved else []
                if not available:
                    available = randomized_block(PRODUCT)
                allocation = available.pop(0)
                db.execute("INSERT INTO allocation VALUES (1,?) ON CONFLICT(id) DO UPDATE SET available=excluded.available",
                           (json.dumps(available),))
                person = {"id": str(uuid4()), "created": now(),
                          "ads": [{"exposure_id": str(uuid4()), "ad_id": p, "condition": c, "position": i}
                                  for i, (p, c) in enumerate(allocation, 1)]}
                save(db, key_hash, person)
            return state(person)
        if not person:
            raise Problem(404, "This demo session could not be found.")
        if route == "session":
            if self.command == "DELETE":
                db.execute("DELETE FROM sessions WHERE key_hash=?", (key_hash,))
                return {"withdrawn": True}
            return state(person)
        current = state(person)
        if route.startswith("rate/") and self.command == "POST":
            exposure = route.split("/", 1)[1]
            ad = next((a for a in person["ads"] if a["exposure_id"] == exposure), None)
            if ad is None:
                raise Problem(404, "This advertisement is unavailable.")
            answers = body["answers"]
            scores = scale_scores(answers)
            if "rating" in ad:
                if any(ad["rating"][k] != v for k, v in answers.items()):
                    raise Problem(409, "This advertisement already has a saved questionnaire.")
                return current
            if current["stage"] != "ad" or current["ad"]["exposure_id"] != exposure:
                raise Problem(409, "Complete the advertisements in their assigned order.")
            checks = ("product_familiarity", "category_interest")
            if any(type(body[k]) is not int or not 1 <= body[k] <= 5 for k in checks):
                raise Problem(422, "Please answer both product questions.")
            events = list({event["id"]: event for event in body["events"][:1200]}.values())
            ad["rating"] = {"at": now(), "questionnaire_ms": body["questionnaire_ms"], **answers, **scores,
                            **{k: body[k] for k in checks}, **summarize_events(events, ad["condition"]),
                            **{f"ms_{k}": v for k, v in body["question_ms"].items()}}
            ad["events"] = events
        elif route == "finish" and self.command == "POST":
            if current["stage"] == "complete":
                return current
            if current["stage"] != "awareness" or set(body["awareness"]) != {a["exposure_id"] for a in person["ads"]}:
                raise Problem(409, "Finish both advertisement ratings before the final questions.")
            if type(body["ai_familiarity"]) is not int or not 1 <= body["ai_familiarity"] <= 5:
                raise Problem(422, "Please answer the AI familiarity question.")
            for ad in person["ads"]:
                reported = body["awareness"][ad["exposure_id"]]
                if any(reported[k] not in {"yes", "no", "not_sure"} for k in ("ai_origin", "noticed")):
                    raise Problem(422, "Please answer the questions for both advertisements.")
                ad["awareness"] = {k: reported.get(k) for k in ("ai_origin", "noticed", "recognition")}
            person.update(completed=True, ai_familiarity=body["ai_familiarity"])
        else:
            raise Problem(404, "This study action is unavailable.")
        save(db, key_hash, person)
        return state(person)

    def research(self, db, route, query, body):
        cookies = SimpleCookie(self.headers.get("Cookie", ""))
        token = cookies["adlab_demo_login"].value if "adlab_demo_login" in cookies else ""
        if route == "login" and self.command == "POST":
            if not compare_digest(str(body.get("password", "")).encode(), PASSWORD.encode()):
                raise Problem(401, "The password was incorrect.")
            token = secrets.token_hex(32)
            LOGINS[token] = time.time() + 8 * 3600
            self.send_json({"signed_in": True}, headers={"Set-Cookie":
                f"adlab_demo_login={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800"})
            return
        if LOGINS.get(token, 0) < time.time():
            raise Problem(401, "Researcher sign-in is required.")
        if route == "logout":
            LOGINS.pop(token, None)
            return {"signed_in": False}
        mode = query.get("mode", ["research"])[0]
        if mode not in {"research", "demo", "synthetic"}:
            raise Problem(422, "Choose a valid dataset.")
        if route == "models":
            return {"history": [], "minimum": MINIMUM}
        rows, people, assignments = data_records(db, "synthetic" if route == "export/synthetic" else mode)
        if route == "dashboard":
            return dashboard(rows, people, assignments, query)
        if route in {"export/complete", "export/synthetic"}:
            out = io.StringIO(newline="")
            columns = list(dict.fromkeys(k for r in (rows or SYNTHETIC) for k in r))
            writer = csv.DictWriter(out, columns)
            writer.writeheader()
            writer.writerows(rows)
            self.send_bytes(out.getvalue().encode("utf-8-sig"), "text/csv",
                            headers={"Content-Disposition": 'attachment; filename="adlab-local-demo.csv"'})
            return
        raise Problem(503, "This feature requires the full backend. The local demo supports study sessions, dashboard summaries and complete CSV exports.")


if __name__ == "__main__":
    parser = ArgumentParser(description="Run the AI AdLab study and demo dashboard on localhost.")
    parser.add_argument("port", nargs="?", type=int, default=PORT)
    parser.add_argument("--open", action="store_true", help="Open the local address in the default browser.")
    options = parser.parse_args()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", options.port), Handler)
    except OSError as error:
        if error.errno != EADDRINUSE and getattr(error, "winerror", None) != 10048:
            raise
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    with server:
        PORT = server.server_port
        url = f"http://127.0.0.1:{PORT}/"
        print(f"AI AdLab local demo is ready on {url}", flush=True)
        print(f"Researcher password file: {KEY_FILE}", flush=True)
        if options.open:
            try:
                if not webbrowser.open(url, new=2):
                    print(f"Open {url} in your browser.", flush=True)
            except (OSError, webbrowser.Error):
                print(f"Open {url} in your browser.", flush=True)
        server.serve_forever()
