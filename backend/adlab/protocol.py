from itertools import permutations
from random import SystemRandom


DISCLOSURE = "AI-generated content"
CONDITIONS = ("A", "B", "C")
ITEMS = {
    "trust": [
        ("t1", "I trust the information provided in this advertisement."),
        ("t2", "I believe the claims made in this advertisement."),
        ("t3", "I consider this advertisement reliable."),
    ],
    "authenticity": [
        ("a1", "This advertisement feels genuine."),
        ("a2", "This advertisement presents the product realistically."),
        ("a3", "This advertisement feels authentic."),
    ],
    "purchase": [
        ("p1", "I am interested in buying this product."),
        ("p2", "I would consider purchasing this product."),
        ("p3", "I am likely to purchase this product if I need it."),
    ],
}
CONTEXT_ITEMS = {
    "product_familiarity": "I am familiar with this type of product.",
    "category_interest": "I am generally interested in this product category.",
    "ai_familiarity": "I am familiar with AI-generated content.",
    "ai_origin": "Do you think this advertisement was created using AI?",
    "noticed": "Did you notice any information about how this advertisement was created?",
    "recognition": "What did the information say about how the advertisement was created?",
}
PRODUCTS = [
    dict(id="headphones", brand="Auralite", name="Studio One Headphones",
         category="Wireless headphones", price=4499, tone="#dce2fb",
         description="Wireless over-ear headphones with soft cushions, 34-hour battery life and ambient sound mode."),
    dict(id="watch", brand="Forma", name="Arc Smartwatch",
         category="Smartwatch", price=5299, tone="#deeee5",
         description="A lightweight smartwatch with an always-on display, activity tracking and up to seven days of battery life."),
    dict(id="bottle", brand="Wellspring", name="Trail 750 Bottle",
         category="Water bottle", price=1299, tone="#f2e7d7",
         description="A 750 ml insulated stainless steel bottle with a leak-resistant lid and a soft matte finish."),
    dict(id="sneakers", brand="Strideworks", name="Daybreak Sneakers",
         category="Sneakers", price=3799, tone="#ece0f4",
         description="Lightweight everyday sneakers with a breathable upper, cushioned step and textured rubber sole."),
    dict(id="backpack", brand="Fieldnote", name="Transit 22 Backpack",
         category="Backpack", price=2899, tone="#deebf2",
         description="A 22-litre commuter backpack with a padded laptop sleeve, water-resistant fabric and quick-access pocket."),
    dict(id="speaker", brand="Monotone", name="Pocket Wave Speaker",
         category="Wireless speaker", price=2499, tone="#f8e1d3",
         description="A compact wireless speaker with water resistance, 12-hour battery life and a built-in carry loop."),
]


def randomized_block(product_ids, rng=None):
    """Each six-participant sub-block contains every ordered condition pair.

    Across 30 sub-blocks, every ordered product pair occurs once with each
    condition pair. At each sub-block, all six products occur at each position.
    """
    rng = rng or SystemRandom()
    products = list(product_ids)
    if len(products) != 6 or len(set(products)) != 6:
        raise ValueError("The study protocol requires six unique products.")
    rng.shuffle(products)
    pairs = list(permutations(CONDITIONS, 2))
    offsets = [(a, shift) for a in range(6) for shift in range(1, 6)]
    rng.shuffle(offsets)
    block = []
    for offset, shift in offsets:
        entries = [
            [(products[(offset + i) % 6], first),
             (products[(offset + i + shift) % 6], second)]
            for i, (first, second) in enumerate(pairs)
        ]
        rng.shuffle(entries)
        block.extend(entries)
    return block


def scale_scores(answers):
    expected = {key for group in ITEMS.values() for key, _ in group}
    if set(answers) != expected or any(type(x) is not int or not 1 <= x <= 5 for x in answers.values()):
        raise ValueError("Answer all nine rating questions with a whole number from 1 to 5.")
    return {scale: sum(answers[k] for k, _ in fields) / len(fields)
            for scale, fields in ITEMS.items()}


EVENT_TYPES = {
    "ad_start", "menu_open", "menu_close", "detail_open", "detail_close",
    "buy_intent", "image_open", "image_close", "scroll", "ad_view",
}
COUNTS = {
    "menu_click_count": "menu_open",
    "product_details_clicks": "detail_open",
    "buy_click_count": "buy_intent",
    "image_interactions": "image_open",
    "scroll_count": "scroll",
}
BEHAVIOUR_FIELDS = [
    "active_view_ms", "total_view_ms", "menu_opened", "menu_click_count",
    "first_menu_ms", "disclosure_visible_ms", "product_details_clicks",
    "buy_clicked", "buy_click_count", "first_product_ms", "image_interactions",
    "scroll_count", "scroll_depth", "interaction_count",
]


def summarize_events(events, condition):
    if not events:
        return dict.fromkeys(BEHAVIOUR_FIELDS)
    timeline = sorted(events, key=lambda event: event["at_ms"])
    views = [event for event in timeline if event["kind"] == "ad_view"]
    view = views[-1] if views else None
    included = [event for event in timeline if not view or event["at_ms"] <= view["at_ms"]]
    counts = {key: sum(event["kind"] == kind for event in included)
              for key, kind in COUNTS.items()}
    total = view["at_ms"] if view else None
    active = min(total, view["active_ms"]) if view and view.get("active_ms") is not None else None
    disclosure = view.get("disclosure_ms") if view else None
    if disclosure is not None and active is not None:
        disclosure = min(active, disclosure)
    return {
        "total_view_ms": total,
        "active_view_ms": active,
        "menu_opened": bool(counts["menu_click_count"]),
        "first_menu_ms": next((e["at_ms"] for e in included if e["kind"] == "menu_open"), None),
        "disclosure_visible_ms": None if condition == "C" else disclosure,
        "buy_clicked": bool(counts["buy_click_count"]),
        "first_product_ms": next((e["at_ms"] for e in included if e["kind"] in
                                  {"detail_open", "buy_intent"}), None),
        "scroll_depth": max((e.get("depth") or 0 for e in included if e["kind"] == "scroll"), default=0),
        "interaction_count": sum(counts.values()),
        **counts,
    }
