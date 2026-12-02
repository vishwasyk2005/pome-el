from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from adlab.app import create_app
from adlab.protocol import ITEMS


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("ADLAB_RESEARCH_PASSWORD", "test-researcher-password")
    with TestClient(create_app(tmp_path)) as c:
        yield c


def session_key(n=1):
    return f"{n:064x}"


def enroll(client, mode="demo", n=1, eligible=True):
    return client.post("/api/study/enroll", json={
        "session_key": session_key(n), "consent": True, "mode": mode, "eligible": eligible,
    })


def headers(n=1):
    return {"X-Study-Key": session_key(n)}


def auth(client):
    assert client.post("/api/research/login", json={"password": "wrong"}).status_code == 401
    response = client.post("/api/research/login", json={"password": "test-researcher-password"})
    assert response.status_code == 200
    assert "HttpOnly" in response.headers["set-cookie"]


def rating(events=None):
    answers = {key: 3 for fields in ITEMS.values() for key, _ in fields}
    return {
        "answers": answers, "product_familiarity": 5, "category_interest": 4,
        "questionnaire_ms": 15200,
        "question_ms": {key: 900 for key in [*answers, "product_familiarity", "category_interest"]},
        "events": events or [],
    }


def ad_rate(client, ad, payload):
    return client.post("/api/study/rate/" + ad["exposure_id"], headers=headers(), json=payload)


def test_consent_auth_and_early_stages(client):
    assert client.get("/api/research/dashboard").status_code == 401
    assert client.get("/api/research/export/complete").status_code == 401
    bad = {"session_key": session_key(), "consent": False, "mode": "demo", "eligible": True}
    assert client.post("/api/study/enroll", json=bad).status_code == 422
    assert enroll(client, mode="research", eligible=False).status_code == 422
    started = enroll(client).json()
    assert started["stage"] == "ad"
    assert enroll(client).json() == started
    assert client.get("/api/study/session", headers=headers()).json() == started
    assert client.get("/api/study/session", headers=headers(2)).status_code == 404


def test_complete_tracking_deduplication_and_withdrawal(client):
    first = enroll(client).json()["ad"]
    click = {"id": str(uuid4()), "kind": "menu_open", "at_ms": 400}
    view = {"id": str(uuid4()), "kind": "ad_view", "at_ms": 6000, "active_ms": 4500, "disclosure_ms": 1400}
    payload = rating([click, click, view])
    second = ad_rate(client, first, payload).json()["ad"]
    assert second["id"] != first["id"] and second["condition"] != first["condition"]
    assert ad_rate(client, first, payload).json()["ad"] == second
    assert ad_rate(client, first, {**payload, "category_interest": 2}).status_code == 409
    assert ad_rate(client, second, rating([click])).status_code == 409
    final = ad_rate(client, second, rating()).json()
    assert final["stage"] == "awareness"
    assert all("condition" not in r for r in final["ads"])
    awareness = {"ai_familiarity": 4, "awareness": {ad["exposure_id"]: {
        "ai_origin": "yes", "noticed": "no", "recognition": None,
    } for ad in final["ads"]}}
    assert client.post("/api/study/finish", headers=headers(), json=awareness).json()["stage"] == "complete"
    assert client.post("/api/study/finish", headers=headers(), json=awareness).status_code == 200
    auth(client)
    demo = client.get("/api/research/dashboard?mode=demo").json()
    assert demo["totals"]["participants"] == demo["totals"]["completed"] == 1
    assert demo["totals"]["exposures"] == 2
    record = next(r for r in demo["rows"] if r["position"] == 1)
    assert record["menu_click_count"] == 1 and record["active_view_ms"] == 4500
    assert record["trust"] == record["authenticity"] == record["purchase"] == 3
    assert client.get("/api/research/dashboard").json()["totals"]["participants"] == 0
    assert len(client.get("/api/research/export/behaviour?mode=demo").text.splitlines()) == 3
    assert client.get("/api/research/export/report?mode=demo").content.startswith(b"%PDF")
    assert client.delete("/api/study/session", headers=headers()).status_code == 200
    assert client.get("/api/research/dashboard?mode=demo").json()["totals"]["participants"] == 0


def test_model_api_rejects_untrained_and_invalid_input(client):
    auth(client)
    endpoint = "/api/research/predict"
    valid = {"position": 1, "condition": "A", "category": "Wireless headphones"}
    assert client.post(endpoint, json=valid).status_code == 409
    assert client.post(endpoint, json={**valid, "active_view_ms": 5, "total_view_ms": 3}).status_code == 422
    assert client.post(endpoint, json={**valid, "trust": 5}).status_code == 422
    assert client.post("/api/research/train").status_code == 422
    assert client.get("/api/research/statistics").json()["primary"] == []
