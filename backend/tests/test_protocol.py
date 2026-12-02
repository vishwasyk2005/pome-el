from collections import Counter
from random import Random
import unittest

from adlab.demo import synthetic_records
from adlab.protocol import CONDITIONS, ITEMS, PRODUCTS, randomized_block, scale_scores, summarize_events


class ProtocolTests(unittest.TestCase):
    def test_all_ordered_pairs_and_product_condition_combinations(self):
        products = [product["id"] for product in PRODUCTS]
        block = randomized_block(products, Random(12))
        self.assertEqual(len(block), 180)
        pairs = Counter()
        exposures = Counter()
        for first, second in block:
            self.assertNotEqual(first[0], second[0])
            self.assertNotEqual(first[1], second[1])
            pairs[first, second] += 1
            for position, (product, condition) in enumerate((first, second), 1):
                exposures[product, condition, position] += 1
        self.assertEqual(set(pairs.values()), {1})
        self.assertEqual(len(exposures), len(products) * len(CONDITIONS) * 2)
        self.assertEqual(set(exposures.values()), {10})
        for i in range(0, 180, 6):
            sub_block = block[i:i + 6]
            self.assertEqual(len({(first[1], second[1]) for first, second in sub_block}), 6)
            self.assertEqual({first[0] for first, _ in sub_block}, set(products))
            self.assertEqual({second[0] for _, second in sub_block}, set(products))

    def test_scores_are_independent_scale_means(self):
        values = {key: n for n, fields in enumerate(ITEMS.values(), 1) for key, _ in fields}
        values["t1"] = 5
        self.assertEqual(scale_scores(values), {"trust": 7 / 3, "authenticity": 2, "purchase": 3})
        for rejected in ({}, {**values, "p3": 6}, {**values, "p3": True}):
            with self.assertRaises(ValueError):
                scale_scores(rejected)

    def test_real_behavior_aggregation_and_missing_timings(self):
        events = [
            {"kind": "menu_open", "at_ms": 1500},
            {"kind": "menu_open", "at_ms": 2750},
            {"kind": "detail_open", "at_ms": 3100},
            {"kind": "buy_intent", "at_ms": 4200},
            {"kind": "image_open", "at_ms": 4800},
            {"kind": "scroll", "at_ms": 5500, "depth": .44},
            {"kind": "ad_view", "at_ms": 8000, "active_ms": 5200, "disclosure_ms": 1100},
            {"kind": "menu_open", "at_ms": 8100},
        ]
        s = summarize_events(events, "B")
        self.assertEqual(s["active_view_ms"], 5200)
        self.assertEqual(s["disclosure_visible_ms"], 1100)
        self.assertEqual(s["menu_click_count"], 2)
        self.assertEqual(s["first_menu_ms"], 1500)
        self.assertEqual(s["first_product_ms"], 3100)
        self.assertEqual(s["scroll_depth"], .44)
        self.assertEqual(s["interaction_count"], 6)
        missing = summarize_events([], "C")
        self.assertIsNone(missing["active_view_ms"])
        self.assertIsNone(missing["first_menu_ms"])
        self.assertIsNone(summarize_events(events, "C")["disclosure_visible_ms"])

    def test_synthetic_data_is_reproducible_and_marked(self):
        rows = synthetic_records()
        self.assertEqual(rows, synthetic_records())
        self.assertEqual(len(rows), 240)
        self.assertEqual(set(Counter(r["participant_id"] for r in rows).values()), {2})
        self.assertEqual({r["dataset"] for r in rows}, {"synthetic"})


if __name__ == "__main__":
    unittest.main()
