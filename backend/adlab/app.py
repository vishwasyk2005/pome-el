from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import date
from hashlib import sha256, scrypt
from hmac import compare_digest
from pathlib import Path
from threading import Lock
from time import time
from typing import Annotated, Literal
from uuid import uuid4
import io
import os
import secrets

import joblib
from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import delete, select

from .analysis import research_statistics
from .data import (COMPLETE_FIELDS, DATA_DICTIONARY, EVENT_FIELDS, QUESTION_FIELDS,
                   apply_filters, assignments, bundle, csv_bytes, event_rows, overview, read_data)
from .ml import feature_frame, predict_scores, train_models
from .protocol import BEHAVIOUR_FIELDS, CONDITIONS, CONTEXT_ITEMS, DISCLOSURE, ITEMS, PRODUCTS, randomized_block, scale_scores, summarize_events
from .schema import Enroll, Finish, LoginInput, Mode, PredictionInput, Rate
from .store import (ASSETS, ROOT, Advertisement, Assignment, Consent, Exposure, Interaction, Login,
                    ModelRun, Participant, Pool, Prediction, Questionnaire, Researcher, Score,
                    catalog_seed, database, now)

PROTOCOL_VERSION = "adlab-1.0"
COOKIE = "adlab_research"
COOKIE_AGE = 8 * 3600
DIST = ROOT / "frontend" / "dist"
PRODUCT_IDS = {product["id"] for product in PRODUCTS}
PRODUCT_CATEGORIES = {product["category"] for product in PRODUCTS}
QUESTION_IDS = {key for group in ITEMS.values() for key, _ in group} | {"product_familiarity", "category_interest"}


def token_hash(key):
    return sha256(key.encode()).hexdigest()


def password_hash(password, salt):
    return scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def attachment(data, filename, content_type):
    return Response(data, media_type=content_type,
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def intro_report(mode, rows, stats_report, model_run):
    out = io.BytesIO()
    style = getSampleStyleSheet()
    title = "AI AdLab | Research summary" if mode == "research" else "AI AdLab | Demonstration summary"
    body = [Paragraph(title, style["Title"]),
            Paragraph(f"Generated {now()} UTC. Protocol {PROTOCOL_VERSION}. Dataset: {mode}.", style["Normal"]),
            Spacer(1, 16), Paragraph("Measured outcomes by disclosure condition", style["Heading2"])]

    def report_table(header, content):
        table = Table([header, *content], repeatRows=1, hAlign="LEFT")
        table.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1a2750")),
                                   ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                                   ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.whitesmoke, colors.white]),
                                   ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                                   ("TOPPADDING", (0, 0), (-1, -1), 7)]))
        return table

    def score(x):
        return f"{x:.2f}" if x is not None else "Unavailable"

    grouped = [(c, overview([r for r in rows if r["condition"] == c])) for c in CONDITIONS]
    body.append(report_table(["Condition", "Exposures", "Trust", "Authenticity", "Purchase intention"],
                             [[c, d["n"], score(d["trust"]), score(d["authenticity"]), score(d["purchase"])]
                              for c, d in grouped]))
    body += [Spacer(1, 12), Paragraph("First exposure | Adjusted comparison", style["Heading2"]),
             Paragraph(stats_report["settings"]["primary"], style["Normal"])]
    if stats_report["primary"]:
        body.append(report_table(["Outcome", "Contrast", "Difference", "95% CI", "Holm p"],
                                 [[r["outcome"], r["contrast"], score(r["difference"]),
                                   f'{r["ci"][0]:.2f}, {r["ci"][1]:.2f}', f'{r["p_adjusted"]:.3f}']
                                  for r in stats_report["primary"]]))
    for note in stats_report["notes"]:
        body.append(Paragraph(note, style["Normal"]))
        body.append(Spacer(1, 6))
    model_note = f"Saved model version {model_run.id}, trained {model_run.trained}." if model_run else "No evaluated model is saved for this dataset."
    body.extend([Paragraph("Machine learning", style["Heading2"]), Paragraph(model_note, style["Normal"]),
                 Paragraph("Business interpretation", style["Heading2"]),
                 Paragraph("Questionnaire scores and simulated purchase clicks are measured responses. Sales and profitability are potential downstream outcomes that require real transaction data.", style["Normal"])])
    SimpleDocTemplate(out, title=title).build(body)
    return out.getvalue()


def create_app(data_dir=None):
    data_dir = Path(data_dir or os.environ.get("ADLAB_DATA_DIR") or ROOT / "data").resolve()
    data_dir.mkdir(parents=True, exist_ok=True)
    engine, Session = database(data_dir)
    minimum = max(10, int(os.environ.get("ADLAB_MIN_PARTICIPANTS", "60")))
    age_min = max(18, int(os.environ.get("ADLAB_AGE_MIN", "18")))
    age_max = max(age_min, int(os.environ.get("ADLAB_AGE_MAX", "29")))
    secure = os.environ.get("ADLAB_SECURE_COOKIES") == "1"
    login_lock, dataset_lock, training_lock = Lock(), Lock(), Lock()
    attempts = defaultdict(deque)

    def write_lock(db):
        if engine.dialect.name == "sqlite":
            db.connection().exec_driver_sql("BEGIN IMMEDIATE")

    @asynccontextmanager
    async def lifespan(_app):
        with Session.begin() as db:
            write_lock(db)
            catalog_seed(db)
            researcher = db.get(Researcher, 1)
            configured = os.environ.get("ADLAB_RESEARCH_PASSWORD")
            if configured and len(configured) < 12:
                raise RuntimeError("ADLAB_RESEARCH_PASSWORD must contain at least 12 characters.")
            if not researcher or configured:
                password_file = data_dir / "researcher-password.txt"
                password = configured
                if not password:
                    if not password_file.exists():
                        password_file.write_text(secrets.token_urlsafe(18), encoding="utf-8")
                    password = password_file.read_text(encoding="utf-8").strip()
                previous = researcher.password_hash.split(":") if researcher else None
                if previous is None or not compare_digest(password_hash(password, previous[0]), previous[1]):
                    salt = secrets.token_hex(16)
                    model = f"{salt}:{password_hash(password, salt)}"
                    if researcher:
                        researcher.password_hash = model
                        db.execute(delete(Login))
                    else:
                        db.add(Researcher(id=1, password_hash=model))
        yield

    app = FastAPI(title="AI AdLab", version=PROTOCOL_VERSION, lifespan=lifespan)
    app.state.session_factory = Session

    @app.middleware("http")
    async def request_policy(request, call_next):
        if request.method in {"POST", "DELETE"}:
            forward_origin = request.headers.get("origin")
            if forward_origin and forward_origin != str(request.base_url).rstrip("/"):
                return JSONResponse({"detail": "Submit this request from the study website."}, status_code=403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_, exc):
        return JSONResponse({"detail": "; ".join(
            f'{"/".join(map(str, error["loc"][1:]))}: {error["msg"]}' for error in exc.errors()
        )}, status_code=422)

    def participant(db, key, locking=False):
        if not key or len(key) != 64:
            raise HTTPException(401, "A valid participant code is required.")
        q = select(Participant).where(Participant.token_hash == token_hash(key))
        row = db.scalar(q.with_for_update() if locking else q)
        if not row:
            raise HTTPException(404, "Study session could not be found.")
        return row

    def participant_state(db, person):
        saved = list(db.scalars(select(Assignment).where(Assignment.participant_id == person.id)
                                .order_by(Assignment.position)))
        current = next((item for item in saved if db.get(Score, item.id) is None), None)
        def ad_data(item):
            product = db.get(Advertisement, item.ad_id).stimulus
            return {**product, "image": f"/study-assets/products/{item.ad_id}.jpg", "exposure_id": item.id,
                    "position": item.position}
        base = {"mode": person.mode}
        if person.status == "complete":
            return {**base, "stage": "complete"}
        if current:
            return {**base, "stage": "ad", "ad": {**ad_data(current), "condition": current.condition}}
        return {**base, "stage": "awareness", "ads": [ad_data(item) for item in saved]}

    def authorized(db, request):
        key = request.cookies.get(COOKIE, "")
        session = db.get(Login, token_hash(key)) if len(key) == 64 else None
        if not session or session.expires < int(time()):
            raise HTTPException(401, "Researcher sign-in is required.")

    def runs(db, mode):
        return list(db.scalars(select(ModelRun).where(ModelRun.mode == mode).order_by(ModelRun.trained.desc())))

    @app.get("/api/protocol")
    def protocol():
        return {"protocol": PROTOCOL_VERSION, "age": [age_min, age_max], "items": ITEMS,
                "context": CONTEXT_ITEMS, "categories": [p["category"] for p in PRODUCTS]}

    @app.post("/api/study/enroll")
    def enroll(payload: Enroll):
        if payload.mode == "research" and not payload.eligible:
            raise HTTPException(422, f"Research eligibility requires ages {age_min}–{age_max} and living in India.")
        if not all((ASSETS / "products" / f"{ad}.jpg").is_file() for ad in PRODUCT_IDS):
            raise HTTPException(503, "Advertisement assets are missing from this installation.")
        with Session.begin() as db:
            write_lock(db)
            pool = db.get(Pool, payload.mode, with_for_update=True)
            existing = db.scalar(select(Participant).where(Participant.token_hash == token_hash(payload.session_key)))
            if existing:
                if existing.mode != payload.mode:
                    raise HTTPException(409, "The participant code already belongs to another study session.")
                return participant_state(db, existing)
            if pool.cursor >= len(pool.block):
                pool.block = randomized_block([p["id"] for p in PRODUCTS])
                pool.cursor = 0
            pair = pool.block[pool.cursor]
            pool.cursor += 1
            created = now()
            person = Participant(id=str(uuid4()), token_hash=token_hash(payload.session_key),
                                 mode=payload.mode, status="active", created=created)
            db.add(person)
            db.flush()
            db.add(Consent(participant_id=person.id, at=created, protocol=PROTOCOL_VERSION, eligible=payload.eligible))
            for position, (ad, condition) in enumerate(pair, 1):
                db.add(Assignment(id=str(uuid4()), participant_id=person.id, position=position,
                                  condition=condition, ad_id=ad))
            db.flush()
            return participant_state(db, person)

    @app.get("/api/study/session")
    def study_session(x_study_key: Annotated[str | None, Header()] = None):
        with Session() as db:
            return participant_state(db, participant(db, x_study_key))

    @app.post("/api/study/rate/{exposure_id}")
    def rate(exposure_id: str, payload: Rate, x_study_key: Annotated[str | None, Header()] = None):
        try:
            scores = scale_scores(payload.answers)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        if set(payload.question_ms) != QUESTION_IDS:
            raise HTTPException(422, "Question timing keys must match the active questionnaire.")
        if payload.questionnaire_ms is not None and any(v is not None and v > payload.questionnaire_ms for v in payload.question_ms.values()):
            raise HTTPException(422, "Question timing exceeds questionnaire duration.")
        events = {}
        for event in payload.events:
            data = event.model_dump(mode="json")
            if data["id"] in events and events[data["id"]] != data:
                raise HTTPException(422, "An event identifier has conflicting values.")
            events[data["id"]] = data
        if sum(event["kind"] == "ad_view" for event in events.values()) > 1:
            raise HTTPException(422, "A rated exposure can have one end-of-viewing event.")
        with Session.begin() as db:
            write_lock(db)
            person = participant(db, x_study_key, locking=True)
            assigned = db.get(Assignment, exposure_id)
            if not assigned or assigned.participant_id != person.id:
                raise HTTPException(404, "This advertisement is unavailable.")
            existing = db.get(Questionnaire, exposure_id)
            if existing:
                if (existing.answers != payload.answers or existing.product_familiarity != payload.product_familiarity
                        or existing.category_interest != payload.category_interest):
                    raise HTTPException(409, "This advertisement already has a saved questionnaire.")
                return participant_state(db, person)
            state = participant_state(db, person)
            if state["stage"] != "ad" or state["ad"]["exposure_id"] != exposure_id:
                raise HTTPException(409, "Complete advertisements in their displayed order.")
            if events and db.scalar(select(Interaction.id).where(Interaction.id.in_(list(events))).limit(1)):
                raise HTTPException(409, "An event identifier is already associated with another exposure.")
            db.add(Exposure(id=exposure_id, at=now(), behaviour=summarize_events(list(events.values()), assigned.condition)))
            db.flush()
            for event_id, event in events.items():
                db.add(Interaction(id=event_id, exposure_id=exposure_id, event=event))
            db.add(Questionnaire(exposure_id=exposure_id, answers=payload.answers, product_familiarity=payload.product_familiarity,
                                 category_interest=payload.category_interest,
                                 timing={"total": payload.questionnaire_ms, "questions": payload.question_ms}))
            db.add(Score(exposure_id=exposure_id, **scores))
            db.flush()
            return participant_state(db, person)

    @app.post("/api/study/finish")
    def finish(payload: Finish, x_study_key: Annotated[str | None, Header()] = None):
        with Session.begin() as db:
            write_lock(db)
            person = participant(db, x_study_key, locking=True)
            if person.status == "complete":
                return participant_state(db, person)
            state = participant_state(db, person)
            if state["stage"] != "awareness" or {str(k) for k in payload.awareness} != {ad["exposure_id"] for ad in state["ads"]}:
                raise HTTPException(409, "Complete both advertisement ratings before the final questions.")
            for exposure_id, awareness in payload.awareness.items():
                db.get(Questionnaire, str(exposure_id)).awareness = awareness.model_dump()
            person.ai_familiarity = payload.ai_familiarity
            person.status = "complete"
            person.completed = now()
            return participant_state(db, person)

    @app.delete("/api/study/session")
    def withdraw(x_study_key: Annotated[str | None, Header()] = None):
        paths = []
        with dataset_lock:
            with Session.begin() as db:
                write_lock(db)
                person = participant(db, x_study_key, locking=True)
                if person.status == "complete":
                    paths = [run.path for run in runs(db, person.mode)]
                    db.execute(delete(ModelRun).where(ModelRun.mode == person.mode))
                db.delete(person)
            for path in paths:
                (data_dir / path).unlink(missing_ok=True)
        return {"withdrawn": True}

    @app.post("/api/research/login")
    def login(payload: LoginInput, request: Request, response: Response):
        fingerprint = request.client.host if request.client else "local"
        with login_lock:
            timestamp = int(time())
            queue = attempts[fingerprint]
            while queue and queue[0] <= timestamp - 600:
                queue.popleft()
            if len(queue) >= 8:
                raise HTTPException(429, "Too many attempts. Try again in ten minutes.")
            queue.append(timestamp)
        with Session.begin() as db:
            researcher = db.get(Researcher, 1)
            salt, expected = researcher.password_hash.split(":")
            if not compare_digest(password_hash(payload.password, salt), expected):
                raise HTTPException(401, "The password was incorrect.")
            key = secrets.token_hex(32)
            db.execute(delete(Login).where(Login.expires <= int(time())))
            db.add(Login(researcher_id=researcher.id, token_hash=token_hash(key), expires=int(time()) + COOKIE_AGE))
        with login_lock:
            attempts.pop(fingerprint, None)
        response.set_cookie(COOKIE, key, max_age=COOKIE_AGE, httponly=True, secure=secure, samesite="strict")
        return {"signed_in": True}

    @app.post("/api/research/logout")
    def logout(request: Request, response: Response):
        with Session.begin() as db:
            key = request.cookies.get(COOKIE, "")
            if len(key) == 64:
                db.execute(delete(Login).where(Login.token_hash == token_hash(key)))
        response.delete_cookie(COOKIE, secure=secure, httponly=True, samesite="strict")
        return {"signed_in": False}

    @app.get("/api/research/dashboard")
    def dashboard(request: Request, mode: Mode = "research", condition: Literal["A", "B", "C"] | None = None,
                  category: str | None = None, position: Literal[1, 2] | None = None,
                  date_from: date | None = None, date_to: date | None = None):
        if date_from and date_to and date_from > date_to:
            raise HTTPException(422, "Start date must be before end date.")
        with Session() as db:
            authorized(db, request)
            rows, people = read_data(db, mode)
            filtered = apply_filters(rows, condition, category, position, date_from, date_to)
            complete = sum(person[1] == "complete" for person in people)
            totals = {"participants": len(people), "completed": complete,
                      "exposures": len(rows), "completion_rate": complete / len(people) if people else None}
            return {"totals": totals, "filtered": overview(filtered),
                    "by_condition": [{"condition": c, **overview([r for r in filtered if r["condition"] == c])} for c in CONDITIONS],
                    "rows": filtered,
                    "participants": [{"id": p[0], "status": p[1], "created": p[2]} for p in people],
                    "balance": assignments(db, mode, rows), "minimum": minimum}

    @app.get("/api/research/statistics")
    def statistics(request: Request, mode: Mode = "research"):
        with Session() as db:
            authorized(db, request)
            rows, _ = read_data(db, mode)
        return research_statistics(rows, mode == "research")

    @app.get("/api/research/models")
    def models(request: Request, mode: Mode = "research"):
        with Session() as db:
            authorized(db, request)
            return {"history": [{"id": r.id, "trained": r.trained, "metrics": r.metrics} for r in runs(db, mode)],
                    "minimum": minimum}

    @app.post("/api/research/train")
    def train(request: Request, mode: Mode = "research"):
        with Session() as db:
            authorized(db, request)
            rows, _ = read_data(db, mode)
        if not training_lock.acquire(blocking=False):
            raise HTTPException(409, "A model training job is already running.")
        try:
            try:
                fitted, metrics = train_models(rows, minimum if mode != "synthetic" else 60)
            except ValueError as exc:
                raise HTTPException(422, str(exc).replace("research data", "demo data") if mode == "demo" else str(exc)) from exc
            run_id = str(uuid4())
            trained = now()
            path = f"{run_id}.joblib"
            with dataset_lock, Session.begin() as db:
                if mode != "synthetic":
                    write_lock(db)
                    current = set(db.scalars(select(Participant.id).where(Participant.mode == mode, Participant.status == "complete")))
                    if not {row["participant_id"] for row in rows} <= current:
                        raise HTTPException(409, "A participant withdrew during training. Start a new training run.")
                joblib.dump({"id": run_id, "trained": trained, "protocol": PROTOCOL_VERSION,
                             "pipelines": fitted, "metrics": metrics}, data_dir / path)
                db.add(ModelRun(id=run_id, mode=mode, trained=trained, path=path, metrics=metrics))
            return {"id": run_id, "trained": trained, "metrics": metrics}
        finally:
            training_lock.release()

    @app.post("/api/research/predict")
    def predict(payload: PredictionInput, request: Request, mode: Mode = "research"):
        if payload.category and payload.category not in PRODUCT_CATEGORIES:
            raise HTTPException(422, "Choose a category in the advertisement catalogue.")
        with dataset_lock, Session.begin() as db:
            authorized(db, request)
            history = runs(db, mode)
            if not history:
                raise HTTPException(409, "Model not trained – insufficient research data or training has not been run.")
            run = history[0]
            model_path = data_dir / run.path
            if not model_path.is_file():
                raise HTTPException(409, "The saved model artifact is missing. Train a new model.")
            matched = None
            if payload.exposure_id:
                records, _ = read_data(db, mode)
                matched = next((row for row in records if row["exposure_id"] == payload.exposure_id), None)
                if matched is None:
                    raise HTTPException(404, "This exposure is unavailable in the selected dataset.")
            frame = feature_frame([matched or payload.model_dump()], payload.variant)
            outcome = {
                k: {"estimate": float(predict_scores(model, frame)[0]),
                    "holdout_p90_error": run.metrics["variants"][payload.variant]["targets"][k]["absolute_error_p90"]}
                for k, model in joblib.load(model_path)["pipelines"][payload.variant].items()
            }
            if not outcome:
                raise HTTPException(409, "No target in this model beat the mean baseline on grouped validation and holdout.")
            db.add(Prediction(id=str(uuid4()), model_id=run.id,
                              exposure_id=payload.exposure_id if mode != "synthetic" else None,
                              values=outcome, at=now()))
            return {"model_version": run.id, "variant": payload.variant, "mode": mode, "outcomes": outcome,
                    "actual": {k: matched[k] for k in ITEMS} if matched else None}

    @app.get("/api/research/export/{kind}")
    def export(kind: Literal["complete", "behaviour", "questionnaire", "assignments", "statistics", "models",
                             "dictionary", "synthetic", "report"], request: Request, mode: Mode = "research"):
        with Session() as db:
            authorized(db, request)
            if kind == "synthetic":
                mode = "synthetic"
            rows, _ = read_data(db, mode)
            prefix = f"adlab-{mode}"
            if kind in {"complete", "synthetic", "questionnaire", "behaviour", "assignments"}:
                if kind == "behaviour":
                    data, fields = ((event_rows(db, mode), EVENT_FIELDS) if mode != "synthetic" else
                                    (rows, ["participant_id", "exposure_id", "condition", "position", *BEHAVIOUR_FIELDS]))
                elif kind == "assignments":
                    dataset = assignments(db, mode, rows)
                    data, fields = dataset["cells"] + dataset["pairs"], ["pair", "ad_id", "position", "condition", "assignments"]
                else:
                    data, fields = rows, QUESTION_FIELDS if kind == "questionnaire" else COMPLETE_FIELDS
                return attachment(csv_bytes(data, fields), f"{prefix}-{kind}.csv", "text/csv")
            metadata = {"protocol": PROTOCOL_VERSION, "generated": now(), "mode": mode,
                        "advertisements": PRODUCTS, "disclosure": DISCLOSURE, "questionnaire": ITEMS,
                        "allocation": "Shuffled six-entry sub-blocks, 180 assignments per complete block"}
            history = runs(db, mode)
            if kind == "report":
                report = intro_report(mode, rows, research_statistics(rows, mode == "research"), history[0] if history else None)
                return attachment(report, f"{prefix}-report.pdf", "application/pdf")
            if kind == "statistics":
                values = research_statistics(rows, mode == "research")
            elif kind == "models":
                values = [{"id": run.id, "trained": run.trained, "metrics": run.metrics} for run in history]
            else:
                values = DATA_DICTIONARY
            return attachment(bundle({"metadata": metadata, kind: values}), f"{prefix}-{kind}.json", "application/json")

    app.mount("/study-assets", StaticFiles(directory=ASSETS), name="study-assets")
    if DIST.is_dir():
        app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
    else:
        @app.get("/")
        def build_instructions():
            return JSONResponse({"detail": "The frontend has not been built. Run npm install and npm run build in frontend."},
                                status_code=503)
    return app


app = create_app()
