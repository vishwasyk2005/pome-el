import csv
import io
import json
from collections import Counter, defaultdict

from sqlalchemy import select

from .demo import synthetic_records
from .protocol import BEHAVIOUR_FIELDS, CONDITIONS, ITEMS, PRODUCTS
from .store import Advertisement, Assignment, Exposure, Interaction, Participant, Questionnaire, Score

DATA_DICTIONARY = {
    "participant_id": "Anonymous study identifier. Two completed exposure rows share an identifier.",
    "exposure_id": "Identifier for one assigned and rated exposure.",
    "dataset": "Source of records: research, collected demo, or synthetic.",
    "ad_id": "Fictional advertisement stimulus ID.",
    "category": "Product category. This protocol uses one ad per category.",
    "condition": "A: visible disclosure. B: menu-based disclosure. C: no disclosure.",
    "position": "Presentation order, 1 or 2.",
    "previous_condition": "Disclosure condition of the first ad, blank for first exposure.",
    "at": "UTC time the exposure questionnaire was accepted.",
    "active_view_ms": "Milliseconds the tab was visible and the ad card was in view.",
    "total_view_ms": "Elapsed milliseconds from showing the ad until opening the rating form.",
    "menu_opened": "Participant opened the information menu at least once.",
    "menu_click_count": "Number of times the information menu was opened.",
    "first_menu_ms": "Elapsed milliseconds to first menu open. Blank if no click.",
    "disclosure_visible_ms": "Milliseconds the label was in view while the ad and tab were active. Blank for condition C or missing tracking.",
    "product_details_clicks": "Number of times product details were opened.",
    "buy_clicked": "Participant clicked the simulated purchase control at least once.",
    "buy_click_count": "Number of simulated purchase clicks.",
    "first_product_ms": "Elapsed milliseconds to first product details or simulated purchase click.",
    "image_interactions": "Number of times the image was expanded.",
    "scroll_count": "Number of sampled scroll steps relevant to the advertisement.",
    "scroll_depth": "Maximum fraction of the page scrolled while the ad was active.",
    "interaction_count": "Sum of menu opens, product opens, simulated purchase clicks, image expands and sampled scroll steps.",
    "ai_origin": "Participant's belief about AI origin: yes, no, or not_sure.",
    "noticed": "Participant's report of noticing origin information: yes, no, or not_sure.",
    "recognition": "Recalled wording (ai, other, not_sure), asked if information was noticed.",
    "recognized_disclosure": "True when participant reports noticing information and identifies AI wording. In C this is a false report.",
    "ai_familiarity": "Self-reported AI familiarity, 1–5.",
    "product_familiarity": "Self-reported familiarity with the type of product, 1–5.",
    "category_interest": "General self-reported interest in this category, 1–5.",
    "questionnaire_ms": "Elapsed active milliseconds on the exposure questionnaire.",
    "trust": "Mean of the three trust items. Self-reported score, 1–5.",
    "authenticity": "Mean of the three perceived authenticity items, 1–5.",
    "purchase": "Mean of the three purchase intention items, 1–5.",
    "event_id": "Client-generated unique UUID used to deduplicate interaction events.",
    "kind": "Interaction event type.",
    "at_ms": "Milliseconds since this advertisement first opened.",
    "active_ms": "Cumulative active time at an ad_view event.",
    "disclosure_ms": "Cumulative visible disclosure time at an ad_view event.",
    "depth": "Fraction of page scrolled at a scroll event.",
    "pair": "Ordered pair of assigned disclosure conditions.",
    "assignments": "Number of times the combination was assigned, including incomplete sessions.",
}
for contents in ITEMS.values():
    for key, label in contents:
        DATA_DICTIONARY[key] = label + " Likert rating 1–5."
for key in ("product_familiarity", "category_interest", *(k for v in ITEMS.values() for k, _ in v)):
    DATA_DICTIONARY[f"ms_{key}"] = f"Active milliseconds to first response for {key}. Blank if unavailable."


def read_data(db, mode):
    if mode == "synthetic":
        rows = synthetic_records()
        return rows, [(row["participant_id"], "complete", row["at"]) for row in rows if row["position"] == 1]
    participants = list(db.execute(select(Participant.id, Participant.status, Participant.created)
                                   .where(Participant.mode == mode).order_by(Participant.created.desc())))
    assigned = dict(db.execute(select(Assignment.participant_id, Assignment.condition).join(Participant)
                               .where(Participant.mode == mode, Assignment.position == 1)).all())
    query = (
        select(Participant, Assignment, Exposure, Questionnaire, Score, Advertisement)
        .join(Assignment, Participant.id == Assignment.participant_id)
        .join(Exposure, Exposure.id == Assignment.id)
        .join(Questionnaire, Questionnaire.exposure_id == Exposure.id)
        .join(Score, Score.exposure_id == Exposure.id)
        .join(Advertisement, Advertisement.id == Assignment.ad_id)
        .where(Participant.mode == mode, Participant.status == "complete")
        .order_by(Exposure.at, Exposure.id)
    )
    rows = []
    for participant, assignment, exposure, survey, score, ad in db.execute(query):
        awareness = survey.awareness or {}
        rows.append({
            "participant_id": participant.id, "exposure_id": exposure.id, "dataset": mode,
            "ad_id": ad.id, "category": ad.stimulus["category"], "condition": assignment.condition,
            "position": assignment.position, "at": exposure.at,
            "previous_condition": assigned.get(participant.id) if assignment.position == 2 else None,
            **exposure.behaviour, **awareness, "ai_familiarity": participant.ai_familiarity,
            "recognized_disclosure": awareness.get("noticed") == "yes" and awareness.get("recognition") == "ai",
            "product_familiarity": survey.product_familiarity, "category_interest": survey.category_interest,
            "questionnaire_ms": survey.timing["total"],
            **{f"ms_{key}": value for key, value in survey.timing["questions"].items()}, **survey.answers,
            "trust": score.trust, "authenticity": score.authenticity, "purchase": score.purchase,
        })
    return rows, participants


def apply_filters(rows, condition=None, category=None, position=None, date_from=None, date_to=None):
    return [
        r for r in rows
        if (condition is None or r["condition"] == condition)
        and (category is None or r["category"] == category)
        and (position is None or r["position"] == position)
        and (date_from is None or r["at"][:10] >= date_from.isoformat())
        and (date_to is None or r["at"][:10] <= date_to.isoformat())
    ]


def average(rows, field):
    values = [r[field] for r in rows if r.get(field) is not None]
    return round(sum(values) / len(values), 6) if values else None


def overview(rows):
    return {
        "n": len(rows), "trust": average(rows, "trust"), "authenticity": average(rows, "authenticity"),
        "purchase": average(rows, "purchase"), "recognized": average(rows, "recognized_disclosure"),
        "menu_rate": average(rows, "menu_opened"), "buy_rate": average(rows, "buy_clicked"),
        "active_ms": average(rows, "active_view_ms"),
    }


def assignments(db, mode, rows):
    if mode == "synthetic":
        records = [(r["participant_id"], r["position"], r["condition"], r["ad_id"]) for r in rows]
    else:
        records = list(db.execute(
            select(Assignment.participant_id, Assignment.position, Assignment.condition, Assignment.ad_id)
            .join(Participant).where(Participant.mode == mode)
        ))
    sequence = defaultdict(dict)
    cells = Counter()
    for pid, position, condition, ad in records:
        sequence[pid][position] = condition
        cells[(ad, position, condition)] += 1
    pairs = Counter("".join(item[position] for position in sorted(item)) for item in sequence.values())
    return {
        "pairs": [{"pair": f"{a} → {b}", "assignments": pairs[a + b]}
                  for a in CONDITIONS for b in CONDITIONS if a != b],
        "cells": [
            {"ad_id": p["id"], "position": k, "condition": c, "assignments": cells[p["id"], k, c]}
            for p in PRODUCTS for k in (1, 2) for c in CONDITIONS
        ],
    }


def event_rows(db, mode):
    query = (
        select(Interaction, Assignment.participant_id).join(Exposure, Exposure.id == Interaction.exposure_id)
        .join(Assignment, Assignment.id == Exposure.id)
        .join(Participant, Participant.id == Assignment.participant_id)
        .where(Participant.mode == mode, Participant.status == "complete")
        .order_by(Interaction.exposure_id, Interaction.id)
    )
    return [{"participant_id": pid, "exposure_id": item.exposure_id, "event_id": item.id,
             **{k: v for k, v in item.event.items() if k != "id"}} for item, pid in db.execute(query)]


def csv_bytes(rows, fields):
    file = io.StringIO(newline="")
    writer = csv.DictWriter(file, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return file.getvalue().encode("utf-8-sig")


COMPLETE_FIELDS = [k for k in DATA_DICTIONARY if k not in
                   {"event_id", "kind", "at_ms", "active_ms", "disclosure_ms", "depth", "pair", "assignments"}]
QUESTION_FIELDS = [k for k in COMPLETE_FIELDS if k not in BEHAVIOUR_FIELDS]
EVENT_FIELDS = ["participant_id", "exposure_id", "event_id", "kind", "at_ms", "active_ms", "disclosure_ms", "depth"]


def bundle(data):
    return json.dumps(data, indent=2, ensure_ascii=False).encode("utf-8")
