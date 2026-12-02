import unittest

import numpy as np

from adlab.demo import synthetic_records
from adlab.ml import feature_frame, grouped_split, predict_scores, train_models


class ModelTests(unittest.TestCase):
    def test_leakage_safe_group_split(self):
        groups = np.repeat([f"p{i}" for i in range(60)], 2)
        train, test, folds = grouped_split(groups)
        assert set(groups[train]).isdisjoint(set(groups[test]))
        assert set(train) | set(test) == set(range(len(groups)))
        for fit, validation in folds:
            assert set(groups[train[fit]]).isdisjoint(set(groups[train[validation]]))
            assert set(groups[train[validation]]).isdisjoint(set(groups[test]))

    def test_primary_features_exclude_questionnaire_and_scores(self):
        frame = feature_frame(synthetic_records(3), "behavioural")
        assert {"trust", "authenticity", "purchase", "ai_origin", "questionnaire_ms"}.isdisjoint(frame.columns)
        assert "ai_origin" in feature_frame(synthetic_records(3), "enhanced")

    def test_model_training_validation_and_prediction_bounds(self):
        dataset = synthetic_records(96)
        with self.assertRaisesRegex(ValueError, "insufficient"):
            train_models(dataset[:4], 60)
        models, metrics = train_models(dataset, 60)
        assert metrics["participants"] == 96
        assert metrics["test_participants"] == 24
        assert len(models["behavioural"]) >= 1
        for variant, targets in models.items():
            for name, model in targets.items():
                measured = metrics["variants"][variant]["targets"][name]
                assert measured["holdout"]["mae"] < measured["baseline"]["mae"]
                unseen = feature_frame([{
                    "condition": "B", "category": "Previously unknown", "position": 1,
                    "active_view_ms": 86_000_000,
                }], variant)
                assert 1 <= predict_scores(model, unseen)[0] <= 5
