import warnings
from itertools import combinations

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats
from statsmodels.stats.multitest import multipletests

from .protocol import CONDITIONS, ITEMS


def finite(values):
    return [float(v) for v in values if v is not None and np.isfinite(v)]


def descriptive(values):
    values = finite(values)
    n = len(values)
    if not n:
        return {"n": 0, "mean": None, "sd": None, "ci": None}
    mean = float(np.mean(values))
    sd = float(np.std(values, ddof=1)) if n > 1 else None
    half_width = float(stats.t.ppf(.975, n - 1) * sd / np.sqrt(n)) if sd is not None else None
    return {"n": n, "mean": mean, "sd": sd,
            "ci": [mean - half_width, mean + half_width] if half_width is not None else None}


def alpha(data, items):
    matrix = pd.DataFrame(data).reindex(columns=[key for key, _ in items]).dropna()
    if len(matrix) < 3 or matrix.sum(axis=1).var() <= 0:
        return None
    k = len(items)
    return float(k / (k - 1) * (1 - matrix.var().sum() / matrix.sum(axis=1).var()))


def hedges_g(left, right):
    n, m = len(left), len(right)
    if min(n, m) < 2:
        return None
    df = n + m - 2
    pooled = ((n - 1) * left.var() + (m - 1) * right.var()) / df
    return float((1 - 3 / (4 * df - 1)) * (left.mean() - right.mean()) / np.sqrt(pooled)) if pooled > 0 else None


def contrasts(model, frame, target):
    results = []
    names = list(model.params.index)
    for left, right in combinations(CONDITIONS, 2):
        weights = np.zeros(len(names))
        for condition, sign in ((left, 1), (right, -1)):
            term = f"C(condition)[T.{condition}]"
            if term in names:
                weights[names.index(term)] = sign
        try:
            test = model.t_test(weights.reshape(1, -1) if hasattr(model, "fe_params") is False
                                else weights[:len(model.fe_params)].reshape(1, -1))
            low, high = test.conf_int().ravel()
            estimate = np.asarray(test.effect).item()
            p = np.asarray(test.pvalue).item()
            if all(map(np.isfinite, (low, high, estimate, p))):
                results.append(dict(outcome=target, contrast=f"{left} vs {right}",
                                    difference=float(estimate), ci=[float(low), float(high)], p=float(p),
                                    hedges_g=hedges_g(frame.loc[frame.condition == left, target],
                                                      frame.loc[frame.condition == right, target])))
        except (ValueError, np.linalg.LinAlgError):
            continue
    return results


def adjust(rows):
    if rows:
        for row, value in zip(rows, multipletests([r["p"] for r in rows], method="holm")[1]):
            row["p_adjusted"] = float(value)
            if value >= .05:
                row["interpretation"] = "Insufficient evidence of a difference"
            elif "difference" in row:
                row["interpretation"] = "Positive difference" if row["difference"] > 0 else "Negative difference"
            else:
                row["interpretation"] = "Evidence of different rates"
    return rows


def research_statistics(rows, include_inference):
    first = [row for row in rows if row["position"] == 1]
    result = {
        "descriptive": [
            {"condition": label, "outcome": target,
             **descriptive(r.get(target) for r in first if r["condition"] == label)}
            for target in ITEMS for label in CONDITIONS
        ],
        "alpha": {target: alpha(first, fields) for target, fields in ITEMS.items()},
        "primary": [], "supplementary": [], "categorical": [], "notes": [],
        "settings": {"primary": "First exposure, OLS with advertisement fixed effects and HC3 intervals",
                     "supplementary": "Both exposures, participant random intercept, advertisement, order, prior condition",
                     "recognition": "First exposure, pairwise Fisher exact tests on reported label recognition",
                     "multiplicity": "Holm within each table", "confidence": .95},
    }
    if not include_inference:
        result["notes"].append("Demonstration data support descriptive exploration. Research inference is disabled.")
        return result
    counts = [sum(r["condition"] == name for r in first) for name in CONDITIONS]
    if min(counts) < 8:
        result["notes"].append("Insufficient research data. Exploratory inference requires at least eight first exposures in each condition.")
        return result
    f = pd.DataFrame(first)
    df = pd.DataFrame(rows)
    df["previous_a"] = (df["previous_condition"] == "A").astype(int)
    df["previous_b"] = (df["previous_condition"] == "B").astype(int)
    for target in ITEMS:
        base = f"{target} ~ C(condition) + C(ad_id)"
        try:
            model = smf.ols(base, f).fit(cov_type="HC3")
            if model.model.rank == len(model.params) and model.df_resid > 0:
                result["primary"].extend(contrasts(model, f, target))
            else:
                result["notes"].append(f"{target}: limited overlap between advertisements and conditions.")
        except (ValueError, np.linalg.LinAlgError):
            result["notes"].append(f"{target}: first-exposure regression could not be fitted.")
        try:
            with warnings.catch_warnings(record=True) as fit_warnings:
                warnings.simplefilter("always")
                mixed = smf.mixedlm(base + " + C(position) + previous_a + previous_b", df,
                                    groups=df["participant_id"]).fit(reml=False, method="powell")
            if mixed.converged and not any("Hessian" in str(w.message) for w in fit_warnings):
                result["supplementary"].extend(contrasts(mixed, df, target))
            else:
                result["notes"].append(f"{target}: repeated-exposure model was unstable.")
        except (ValueError, np.linalg.LinAlgError):
            result["notes"].append(f"{target}: repeated-exposure model could not be fitted.")
    for left, right in combinations(CONDITIONS, 2):
        groups = [f.loc[f.condition == name, "recognized_disclosure"].dropna().astype(bool)
                  for name in (left, right)]
        if all(len(group) for group in groups):
            table = [[int(g.sum()), int(len(g) - g.sum())] for g in groups]
            test = stats.fisher_exact(table)
            result["categorical"].append({"contrast": f"{left} vs {right}",
                                          "counts": table, "p": float(test.pvalue)})
    for key in ("primary", "supplementary", "categorical"):
        adjust(result[key])
    result["notes"].append("Product category and ad identity are collinear with one ad per category. The models use advertisement identity.")
    result["notes"].append("Analysis uses completed participants. Attrition and second-exposure carryover can affect interpretation.")
    return result
