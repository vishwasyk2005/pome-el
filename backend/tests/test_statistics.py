from adlab.analysis import research_statistics
from adlab.demo import synthetic_records


def test_inference_guards_and_repeated_observations():
    fixture = synthetic_records(120)
    assert research_statistics(fixture, False)["primary"] == []
    assert research_statistics(fixture[:12], True)["primary"] == []
    report = research_statistics(fixture, True)
    assert len(report["primary"]) == 9
    assert len(report["categorical"]) == 3
    assert sum(r["n"] for r in report["descriptive"]) == 360
    assert all(0 <= row["p_adjusted"] <= 1 for row in report["primary"])
