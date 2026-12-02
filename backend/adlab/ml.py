import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .protocol import BEHAVIOUR_FIELDS, ITEMS


BASE_NUMERIC = BEHAVIOUR_FIELDS + ["position"]
BASE_CATEGORICAL = ["condition", "category"]
ENHANCED_NUMERIC = ["ai_familiarity"]
ENHANCED_CATEGORICAL = ["ai_origin", "noticed", "recognition"]
SEED = 418


def input_features(variant):
    if variant == "enhanced":
        return BASE_NUMERIC + ENHANCED_NUMERIC, BASE_CATEGORICAL + ENHANCED_CATEGORICAL
    return BASE_NUMERIC, BASE_CATEGORICAL


def feature_frame(records, variant):
    nums, cats = input_features(variant)
    frame = pd.DataFrame(records).reindex(columns=nums + cats)
    for key in nums:
        frame[key] = pd.to_numeric(frame[key], errors="coerce").astype(float)
    for key in cats:
        frame[key] = frame[key].astype("string").fillna("Missing").astype(str)
    return frame


def grouped_split(groups):
    samples = np.arange(len(groups))
    train, holdout = next(GroupShuffleSplit(n_splits=1, test_size=.25, random_state=SEED)
                          .split(samples, groups=groups))
    folds = list(GroupKFold(n_splits=5).split(train, groups=np.asarray(groups)[train]))
    return train, holdout, folds


def candidates(train_size):
    definitions = [
        ("Mean baseline", DummyRegressor(strategy="mean")),
        ("Linear regression", LinearRegression()),
        ("Ridge regression", Ridge(alpha=5)),
        ("Random forest", RandomForestRegressor(n_estimators=75, min_samples_leaf=5, random_state=SEED)),
    ]
    if train_size >= 120:
        definitions.append(("Gradient boosting", GradientBoostingRegressor(max_depth=2, random_state=SEED)))
    return definitions


def pipeline(numeric, categorical, estimator):
    preprocess = ColumnTransformer([
        ("numbers", Pipeline([("impute", SimpleImputer(add_indicator=True, keep_empty_features=True)),
                              ("scale", StandardScaler())]), numeric),
        ("categories", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical),
    ])
    return Pipeline([("preprocess", preprocess), ("model", estimator)])


def predict_scores(estimator, frames):
    return np.clip(estimator.predict(frames), 1, 5)


def evaluation(actual, predicted):
    return {
        "mae": float(mean_absolute_error(actual, predicted)),
        "rmse": float(mean_squared_error(actual, predicted) ** .5),
        "r2": float(r2_score(actual, predicted)) if np.var(actual) > 0 else None,
    }


def train_models(rows, minimum):
    raw = pd.DataFrame(rows)
    if raw.empty or raw["participant_id"].nunique() < minimum:
        raise ValueError(f"Model not trained – insufficient research data. Minimum {minimum} complete participants.")
    raw = raw.drop_duplicates(["participant_id", "position"]).reset_index(drop=True)
    groups = raw["participant_id"].to_numpy()
    train, holdout, folds = grouped_split(groups)
    metrics = {"participants": int(len(set(groups))), "rows": len(raw),
               "train_participants": len(set(groups[train])), "test_participants": len(set(groups[holdout])),
               "folds": len(folds), "seed": SEED, "variants": {}}
    models = {}
    for variant in ("behavioural", "enhanced"):
        records = raw.to_dict("records")
        X = feature_frame(records, variant)
        nums, cats = input_features(variant)
        metrics["variants"][variant] = {"features": nums + cats, "targets": {}}
        models[variant] = {}
        for target in ITEMS:
            y = raw[target].to_numpy(dtype=float)
            if not np.isfinite(y).all() or (y < 1).any() or (y > 5).any():
                raise ValueError(f"Invalid scale values for {target}.")
            comparison, fitted = [], {}
            for name, model in candidates(len(train)):
                estimator = pipeline(nums, cats, model)
                scores = [float(mean_absolute_error(y[train[val]], predict_scores(
                    clone(estimator).fit(X.iloc[train[fit]], y[train[fit]]), X.iloc[train[val]])))
                    for fit, val in folds]
                comparison.append({"model": name, "cv_mae": float(np.mean(scores)),
                                   "cv_sd": float(np.std(scores, ddof=1)), "fold_mae": scores})
                fitted[name] = estimator
            comparison.sort(key=lambda row: row["cv_mae"])
            selected = comparison[0]["model"]
            baseline = fitted["Mean baseline"].fit(X.iloc[train], y[train])
            best = fitted[selected].fit(X.iloc[train], y[train])
            test_x, test_y = X.iloc[holdout], y[holdout]
            predicted = predict_scores(best, test_x)
            test = evaluation(test_y, predicted)
            baseline_test = evaluation(test_y, predict_scores(baseline, test_x))
            enables = selected != "Mean baseline" and test["mae"] < baseline_test["mae"]
            importance = permutation_importance(
                best, test_x, test_y, n_repeats=4, random_state=SEED,
                scoring=lambda estimator, features, truth:
                -float(mean_absolute_error(truth, predict_scores(estimator, features))),
            )
            metrics["variants"][variant]["targets"][target] = {
                "selected": selected, "comparison": comparison, "holdout": test, "baseline": baseline_test,
                "prediction_enabled": enables,
                "importance": sorted(
                    [{"feature": k, "delta_mae": float(v)} for k, v in zip(X.columns, importance.importances_mean)],
                    key=lambda v: -v["delta_mae"]),
                "points": [{"actual": float(a), "predicted": float(p), "residual": float(a - p)}
                           for a, p in zip(test_y, predicted)][:500],
                "absolute_error_p90": float(np.quantile(np.abs(test_y - predicted), .90)),
            }
            if enables:
                models[variant][target] = best
    return models, metrics
