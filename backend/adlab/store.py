from datetime import datetime, timezone
from pathlib import Path
import os

from dotenv import load_dotenv
from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String, UniqueConstraint, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .protocol import PRODUCTS

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
ASSETS = ROOT / "assets"


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class Base(DeclarativeBase):
    pass


class Researcher(Base):
    __tablename__ = "researchers"
    id: Mapped[int] = mapped_column(primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(160))


class Login(Base):
    __tablename__ = "researcher_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    researcher_id: Mapped[int] = mapped_column(ForeignKey("researchers.id", ondelete="CASCADE"))
    expires: Mapped[int] = mapped_column(Integer)


class Participant(Base):
    __tablename__ = "participants"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    mode: Mapped[str] = mapped_column(String(12), index=True)
    status: Mapped[str] = mapped_column(String(16), index=True)
    created: Mapped[str] = mapped_column(String(40))
    completed: Mapped[str | None] = mapped_column(String(40))
    ai_familiarity: Mapped[int | None]


class Consent(Base):
    __tablename__ = "consents"
    participant_id: Mapped[str] = mapped_column(ForeignKey("participants.id", ondelete="CASCADE"), primary_key=True)
    protocol: Mapped[str] = mapped_column(String(40))
    eligible: Mapped[bool] = mapped_column(Boolean)
    at: Mapped[str] = mapped_column(String(40))


class Advertisement(Base):
    __tablename__ = "advertisements"
    id: Mapped[str] = mapped_column(String(30), primary_key=True)
    stimulus: Mapped[dict] = mapped_column(JSON)


class Pool(Base):
    __tablename__ = "allocation_pools"
    mode: Mapped[str] = mapped_column(String(12), primary_key=True)
    block: Mapped[list] = mapped_column(JSON)
    cursor: Mapped[int]


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (UniqueConstraint("participant_id", "position"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("participants.id", ondelete="CASCADE"), index=True)
    ad_id: Mapped[str] = mapped_column(ForeignKey("advertisements.id"))
    position: Mapped[int]
    condition: Mapped[str] = mapped_column(String(1))


class Exposure(Base):
    __tablename__ = "exposures"
    id: Mapped[str] = mapped_column(ForeignKey("assignments.id", ondelete="CASCADE"), primary_key=True)
    at: Mapped[str] = mapped_column(String(40))
    behaviour: Mapped[dict] = mapped_column(JSON)


class Interaction(Base):
    __tablename__ = "interactions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    exposure_id: Mapped[str] = mapped_column(ForeignKey("exposures.id", ondelete="CASCADE"), index=True)
    event: Mapped[dict] = mapped_column(JSON)


class Questionnaire(Base):
    __tablename__ = "questionnaires"
    exposure_id: Mapped[str] = mapped_column(ForeignKey("exposures.id", ondelete="CASCADE"), primary_key=True)
    answers: Mapped[dict] = mapped_column(JSON)
    timing: Mapped[dict] = mapped_column(JSON)
    awareness: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    product_familiarity: Mapped[int]
    category_interest: Mapped[int]


class Score(Base):
    __tablename__ = "scores"
    exposure_id: Mapped[str] = mapped_column(ForeignKey("exposures.id", ondelete="CASCADE"), primary_key=True)
    trust: Mapped[float]
    authenticity: Mapped[float]
    purchase: Mapped[float]


class ModelRun(Base):
    __tablename__ = "model_runs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    mode: Mapped[str] = mapped_column(String(12), index=True)
    trained: Mapped[str] = mapped_column(String(40))
    path: Mapped[str] = mapped_column(String(100))
    metrics: Mapped[dict] = mapped_column(JSON)


class Prediction(Base):
    __tablename__ = "predictions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    model_id: Mapped[str] = mapped_column(ForeignKey("model_runs.id", ondelete="CASCADE"), index=True)
    exposure_id: Mapped[str | None] = mapped_column(ForeignKey("exposures.id", ondelete="CASCADE"))
    at: Mapped[str] = mapped_column(String(40))
    values: Mapped[dict] = mapped_column(JSON)


def database(data_dir):
    url = os.environ.get("DATABASE_URL") or f"sqlite:///{(data_dir / 'adlab.sqlite').as_posix()}"
    engine = create_engine(url)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def set_sqlite_flags(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("PRAGMA busy_timeout=15000")
    Base.metadata.create_all(engine)
    return engine, sessionmaker(engine, expire_on_commit=False)


def catalog_seed(db):
    for product in PRODUCTS:
        if db.get(Advertisement, product["id"]) is None:
            db.add(Advertisement(id=product["id"], stimulus=product))
    for mode in ("research", "demo"):
        if db.get(Pool, mode) is None:
            db.add(Pool(mode=mode, block=[], cursor=0))
