import random
from datetime import datetime, timedelta, timezone

from .protocol import ITEMS, PRODUCTS, randomized_block, scale_scores


def synthetic_records(size=120):
    rng = random.Random(2026)
    products = {item["id"]: item for item in PRODUCTS}
    block = randomized_block(products, rng)
    rows = []
    for i, assignments in enumerate(block[:size], 1):
        created = (datetime(2026, 11, 1, tzinfo=timezone.utc) + timedelta(hours=i * 2)).isoformat()
        disposition = rng.gauss(0, .48)
        for position, (ad_id, condition) in enumerate(assignments, 1):
            menu = rng.choices([0, 1, 2, 3], [.53, .36, .09, .02])[0]
            active = rng.randint(4800, 55000)
            depth = round(rng.random(), 2)
            details = rng.choices([0, 1, 2], [.45, .47, .08])[0]
            buy = int(bool(details) and rng.random() < .48)
            image = rng.randint(0, 1)
            scroll = rng.randint(0, 7)
            noticed = rng.random() < ({"A": .79, "B": .60 if menu else .1, "C": .07}[condition])
            label = rng.random() < (.86 if condition != "C" else .57)
            ai_origin = rng.choice(["yes", "not_sure", "no"])
            ai_familiarity = 1 + i % 5
            answered = {}
            for target, fields in ITEMS.items():
                mean = 2.13 + active / 23100 + .62 * details + disposition + .24 * buy
                mean += {"A": .08, "B": .22, "C": .00}[condition]
                mean += {"trust": .16, "authenticity": .03, "purchase": -.36}[target]
                for key, _ in fields:
                    answered[key] = max(1, min(5, round(mean + rng.gauss(0, .62))))
            rows.append({
                "participant_id": f"synthetic-{i:03d}", "exposure_id": f"synthetic-{i:03d}-{position}",
                "dataset": "synthetic", "ad_id": ad_id, "category": products[ad_id]["category"],
                "condition": condition, "position": position, "previous_condition": assignments[0][1] if position == 2 else None,
                "at": created, "active_view_ms": active, "total_view_ms": active + rng.randint(250, 8500),
                "menu_opened": bool(menu), "menu_click_count": menu,
                "first_menu_ms": rng.randint(800, 4000) if menu else None,
                "disclosure_visible_ms": None if condition == "C" else active // (1 if condition == "A" else 3) if menu or condition == "A" else 0,
                "product_details_clicks": details, "buy_clicked": bool(buy), "buy_click_count": buy,
                "first_product_ms": rng.randint(900, 4100) if details else None,
                "image_interactions": image, "scroll_depth": depth, "scroll_count": scroll,
                "interaction_count": menu + details + buy + image + scroll,
                "ai_origin": ai_origin, "noticed": "yes" if noticed else "no",
                "recognition": ("ai" if label else "other") if noticed else None,
                "recognized_disclosure": bool(noticed and label), "ai_familiarity": ai_familiarity,
                "product_familiarity": rng.randint(1, 5), "category_interest": rng.randint(1, 5),
                "questionnaire_ms": rng.randint(19000, 52000), **answered, **scale_scores(answered),
            })
    return rows
