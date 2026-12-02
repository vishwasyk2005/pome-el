import React, { useEffect, useState } from "react";
import { Brain, FlaskConical, Play } from "lucide-react";
import { api, datasetLabels, errorText, format, humanize, labels, outcomes, post } from "./api.js";
import { Bars, ScatterPlot } from "./charts.js";
import { Alert, Button, Card, DataTable, Empty } from "./ui.js";
const variants = { behavioural: "Behavioural only", enhanced: "Enhanced with awareness" };
export function LearningLab({ mode, categories, rows, minimum, participants }) {
    const [history, setHistory] = useState([]);
    const [runId, setRunId] = useState("");
    const [variant, setVariant] = useState("behavioural");
    const [target, setTarget] = useState("trust");
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const query = "?mode=" + mode;
    useEffect(() => {
        const controller = new AbortController();
        api("/research/models" + query, { signal: controller.signal }).then(result => {
            setHistory(result.history);
            setRunId(result.history[0]?.id || "");
        }).catch(err => { if (!controller.signal.aborted)
            setError(errorText(err)); })
            .finally(() => { if (!controller.signal.aborted)
            setLoading(false); });
        return () => controller.abort();
    }, [query]);
    async function train() {
        setBusy(true);
        setError("");
        try {
            const result = await api("/research/train" + query, { method: "POST" });
            setHistory(current => [result, ...current]);
            setRunId(result.id);
        }
        catch (err) {
            setError(errorText(err));
        }
        finally {
            setBusy(false);
        }
    }
    const run = history.find(item => item.id === runId);
    const evaluation = run?.metrics.variants[variant].targets[target];
    const threshold = mode === "synthetic" ? 60 : minimum;
    const assay = datasetLabels[mode];
    return React.createElement(React.Fragment, null,
        React.createElement(Card, { className: "table-card lab-banner" },
            React.createElement("span", { className: "detail-icon" },
                React.createElement(Brain, { size: 22 })),
            React.createElement("div", null,
                React.createElement("h2", null, "Grouped model training"),
                React.createElement("p", null,
                    participants,
                    " complete participants \u00B7 ",
                    participants * 2,
                    " exposures \u00B7 minimum ",
                    threshold,
                    " participants")),
            React.createElement(Button, { onClick: () => void train(), disabled: busy || loading || participants < threshold },
                React.createElement(Play, { size: 16 }),
                " ",
                busy ? "Training models…" : "Train models")),
        error && React.createElement(Alert, { error: true }, error),
        busy && React.createElement(Alert, null, "Running five-fold grouped validation and evaluating the selected models on held-out participants."),
        !loading && !history.length && React.createElement(Alert, null, participants < threshold
            ? `Model not trained – insufficient ${mode === "research" ? "research" : "demo"} data.`
            : "No model has been trained for this dataset. Start a training run to evaluate the candidate regressors."),
        React.createElement(Card, { className: "table-card" },
            React.createElement("div", { className: "card-head" },
                React.createElement("div", null,
                    React.createElement("h2", null, "Available features"),
                    React.createElement("p", null, "The behavioural model uses pre-questionnaire data. The enhanced model adds AI familiarity and awareness."))),
            React.createElement("div", { className: "feature-list" }, (run?.metrics.variants[variant].features ?? [
                "active_view_ms", "total_view_ms", "menu_opened", "menu_click_count", "first_menu_ms",
                "disclosure_visible_ms", "product_details_clicks", "buy_clicked", "buy_click_count", "first_product_ms",
                "image_interactions", "scroll_count", "scroll_depth", "interaction_count", "condition", "position", "category",
            ]).map(key => React.createElement("span", { className: "tag", key: key }, humanize(key))))),
        run && evaluation && React.createElement(React.Fragment, null,
            React.createElement(Card, { className: "filters lab-filters" },
                React.createElement("label", null,
                    "Model version",
                    React.createElement("select", { className: "input", value: runId, onChange: event => setRunId(event.target.value) }, history.map(r => React.createElement("option", { key: r.id, value: r.id },
                        new Date(r.trained).toLocaleString("en-IN"),
                        " \u00B7 ",
                        r.id.slice(0, 8))))),
                React.createElement("label", null,
                    "Feature set",
                    React.createElement("select", { className: "input", value: variant, onChange: event => setVariant(event.target.value) }, Object.entries(variants).map(([key, value]) => React.createElement("option", { key: key, value: key }, value)))),
                React.createElement("label", null,
                    "Outcome",
                    React.createElement("select", { className: "input", value: target, onChange: event => setTarget(event.target.value) }, outcomes.map(k => React.createElement("option", { key: k, value: k }, labels[k]))))),
            React.createElement("div", { className: "lab-metrics" },
                React.createElement(Card, null,
                    React.createElement("small", null, "Holdout MAE"),
                    React.createElement("strong", null, format(evaluation.holdout.mae, 3)),
                    React.createElement("span", null,
                        "Baseline ",
                        format(evaluation.baseline.mae, 3))),
                React.createElement(Card, null,
                    React.createElement("small", null, "Holdout RMSE"),
                    React.createElement("strong", null, format(evaluation.holdout.rmse, 3)),
                    React.createElement("span", null,
                        "Baseline ",
                        format(evaluation.baseline.rmse, 3))),
                React.createElement(Card, null,
                    React.createElement("small", null, "Holdout R\u00B2"),
                    React.createElement("strong", null, format(evaluation.holdout.r2, 3)),
                    React.createElement("span", null,
                        "Baseline ",
                        format(evaluation.baseline.r2, 3)))),
            React.createElement(Card, { className: "table-card" },
                React.createElement("h2", null, "Model comparison"),
                React.createElement("p", { className: "muted" },
                    run.metrics.folds,
                    " grouped folds \u00B7 ",
                    run.metrics.train_participants,
                    " training participants \u00B7 ",
                    run.metrics.test_participants,
                    " unseen holdout participants"),
                React.createElement(DataTable, { columns: ["Regressor", "Mean validation MAE", "Fold SD", "Selection"], rows: evaluation.comparison.map(c => [c.model, format(c.cv_mae, 3), format(c.cv_sd, 3), c.model === evaluation.selected ? React.createElement("span", { className: "tag tag-complete" }, "Selected") : "—"]) }),
                React.createElement("p", { className: "muted" }, evaluation.prediction_enabled ? "Prediction enabled for this outcome." :
                    "Prediction is unavailable for this outcome because the selected model did not outperform the mean baseline in both evaluation stages.")),
            React.createElement("div", { className: "chart-grid" },
                React.createElement(ScatterPlot, { title: "Actual versus predicted", detail: assay + " · grouped participant holdout", rows: evaluation.points, x: "actual", y: "predicted", labelX: "Actual score", labelY: "Predicted score", outcome: true, reference: true }),
                React.createElement(ScatterPlot, { title: "Holdout residuals", detail: assay + " · actual score minus prediction", rows: evaluation.points, x: "predicted", y: "residual", labelX: "Predicted score", labelY: "Residual", outcome: true, residual: true })),
            React.createElement(Bars, { title: "Permutation importance", detail: assay + " · change in holdout MAE when a feature is shuffled", x: "feature", rows: evaluation.importance.slice(0, 6).map(p => ({ ...p, feature: p.feature.replaceAll("_", " ").replace("view ms", "view") })), series: [{ key: "delta_mae", label: "Change in MAE" }] }),
            React.createElement(PredictionPanel, { key: variant + history[0]?.id, mode: mode, variant: variant, categories: categories, rows: rows, enabled: Boolean(history[0] && Object.values(history[0].metrics.variants[variant].targets).some(item => item.prediction_enabled)) })));
}
const numbers = [
    ["active_view_ms", "Active viewing (ms)"], ["total_view_ms", "Total viewing (ms)"],
    ["menu_click_count", "Menu openings"], ["first_menu_ms", "First menu click (ms)"],
    ["disclosure_visible_ms", "Disclosure visible (ms)"], ["product_details_clicks", "Product detail clicks"],
    ["buy_click_count", "Simulated purchase clicks"], ["first_product_ms", "First product click (ms)"],
    ["image_interactions", "Image interactions"], ["scroll_count", "Scroll events"],
    ["scroll_depth", "Maximum scroll depth (0–1)"], ["interaction_count", "Total interactions"],
];
function PredictionPanel({ mode, variant, categories, rows, enabled }) {
    const [method, setMethod] = useState("session");
    const [exposure, setExposure] = useState("");
    const [values, setValues] = useState({ position: "1", condition: "A", category: categories[0] || "" });
    const [prediction, setPrediction] = useState();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const change = (key, value) => setValues(v => ({ ...v, [key]: value }));
    async function predict(event) {
        event.preventDefault();
        setBusy(true);
        setError("");
        setPrediction(undefined);
        const payload = method === "session" ? { variant, exposure_id: exposure } : {
            variant, condition: values.condition, category: values.category, position: Number(values.position),
            ...Object.fromEntries(numbers.filter(([k]) => values[k] !== undefined && values[k] !== "").map(([k]) => [k, Number(values[k])])),
            menu_opened: values.menu_click_count ? Number(values.menu_click_count) > 0 : null,
            buy_clicked: values.buy_click_count ? Number(values.buy_click_count) > 0 : null,
            ...(variant === "enhanced" ? { ai_familiarity: Number(values.ai_familiarity), ai_origin: values.ai_origin,
                noticed: values.noticed, recognition: values.noticed === "yes" ? values.recognition : null } : {}),
        };
        try {
            setPrediction(await api("/research/predict?mode=" + mode, post(payload)));
        }
        catch (err) {
            setError(errorText(err));
        }
        finally {
            setBusy(false);
        }
    }
    const select = (label, field, options) => React.createElement("label", null,
        label,
        React.createElement("select", { className: "input", value: values[field] || "", onChange: event => change(field, event.target.value), required: true },
            React.createElement("option", { value: "", disabled: true }, "Choose one"),
            options.map(([key, caption]) => React.createElement("option", { value: key, key: key }, caption))));
    return React.createElement(Card, { className: "table-card" },
        React.createElement("h2", null, "Prediction sandbox"),
        React.createElement("p", { className: "muted" },
            "Estimates of self-reported ratings using the latest saved ",
            variants[variant].toLowerCase(),
            " model for this dataset."),
        enabled ? React.createElement("form", { className: "stack", onSubmit: predict },
            React.createElement("label", null,
                "Prediction input",
                React.createElement("select", { className: "input", value: method, onChange: e => { setMethod(e.target.value); setPrediction(undefined); } },
                    React.createElement("option", { value: "session" }, "Recorded exposure"),
                    React.createElement("option", { value: "manual" }, "Manual parameters"))),
            method === "session" ? React.createElement("label", null,
                "Exposure",
                React.createElement("select", { className: "input", value: exposure, onChange: e => setExposure(e.target.value), required: true },
                    React.createElement("option", { value: "" }, "Choose an exposure"),
                    rows.map(row => React.createElement("option", { value: row.exposure_id, key: row.exposure_id },
                        row.exposure_id.slice(0, 26),
                        " \u00B7 ",
                        row.category,
                        " \u00B7 ",
                        row.condition,
                        " \u00B7 Ad ",
                        row.position)))) : React.createElement(React.Fragment, null,
                React.createElement("p", { className: "muted" }, "Leave unmeasured values blank. Enter times in milliseconds."),
                React.createElement("div", { className: "manual-grid" },
                    select("Condition", "condition", [["A", "A · Visible"], ["B", "B · Menu"], ["C", "C · None"]]),
                    select("Presentation order", "position", [["1", "First ad"], ["2", "Second ad"]]),
                    select("Product category", "category", categories.map(c => [c, c])),
                    numbers.map(([key, caption]) => React.createElement("label", { key: key },
                        caption,
                        React.createElement("input", { className: "input", type: "number", min: "0", max: key === "scroll_depth" ? 1 : undefined, step: key === "scroll_depth" ? .01 : 1, value: values[key] || "", onChange: e => change(key, e.target.value) }))),
                    variant === "enhanced" && React.createElement(React.Fragment, null,
                        React.createElement("label", null,
                            "AI familiarity (1\u20135)",
                            React.createElement("input", { className: "input", type: "number", min: 1, max: 5, value: values.ai_familiarity || "", onChange: e => change("ai_familiarity", e.target.value), required: true })),
                        select("Believes ad used AI", "ai_origin", [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]]),
                        select("Noticed origin information", "noticed", [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]]),
                        values.noticed === "yes" && select("Recognized wording", "recognition", [["ai", "AI was used"], ["other", "Something else"], ["not_sure", "Not sure"]])))),
            React.createElement(Button, { type: "submit", disabled: busy },
                React.createElement(FlaskConical, { size: 16 }),
                " ",
                busy ? "Estimating…" : "Estimate scores")) : React.createElement(Empty, null, "No outcome from the latest version is eligible for prediction."),
        error && React.createElement(Alert, { error: true }, error),
        prediction && React.createElement(React.Fragment, null,
            React.createElement(DataTable, { columns: ["Outcome", "Predicted / 5", "Actual / 5", "90th percentile holdout absolute error"], rows: outcomes.map(key => [labels[key], format(prediction.outcomes[key]?.estimate),
                    format(prediction.actual?.[key]), format(prediction.outcomes[key]?.holdout_p90_error)]) }),
            React.createElement("p", { className: "muted" }, "Holdout errors describe past held-out cases. They do not provide a case-specific prediction interval.")));
}
export function StatisticalLab({ mode }) {
    const [result, setResult] = useState();
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        api("/research/statistics?mode=" + mode, { signal: controller.signal }).then(setResult)
            .catch(err => { if (!controller.signal.aborted)
            setError(errorText(err)); });
        return () => controller.abort();
    }, [mode]);
    if (error)
        return React.createElement(Alert, { error: true }, error);
    if (!result)
        return React.createElement(Alert, null, "Calculating statistics\u2026");
    const interval = (ci) => ci ? ci.map(n => format(n)).join(" to ") : "—";
    const contrastTable = (rows) => React.createElement(DataTable, { columns: ["Outcome", "Contrast", "Difference", "95% CI", "Hedges’ g", "Holm p", "Evidence"], rows: rows.map(r => [labels[r.outcome], r.contrast, format(r.difference), interval(r.ci), format(r.hedges_g), format(r.p_adjusted, 3), r.interpretation]) });
    return React.createElement(React.Fragment, null,
        result.notes.map(note => React.createElement(Alert, { key: note }, note)),
        React.createElement("div", { className: "chart-grid" },
            React.createElement(Card, { className: "table-card" },
                React.createElement("h2", null, "First-exposure descriptive statistics"),
                React.createElement(DataTable, { columns: ["Outcome", "Condition", "n", "Mean", "SD", "95% CI"], rows: result.descriptive.map(r => [labels[r.outcome], r.condition, r.n, format(r.mean), format(r.sd), interval(r.ci)]) })),
            React.createElement(Card, { className: "table-card" },
                React.createElement("h2", null, "Scale reliability"),
                React.createElement("p", { className: "muted" }, "Cronbach\u2019s alpha for first-exposure responses."),
                React.createElement(DataTable, { columns: ["Outcome", "Cronbach’s alpha"], rows: outcomes.map(key => [labels[key], format(result.alpha[key], 3)]) }))),
        React.createElement(Card, { className: "table-card" },
            React.createElement("h2", null, "Primary comparisons"),
            React.createElement("p", { className: "muted" },
                result.settings.primary,
                ". Hedges\u2019 g is an unadjusted standardized difference."),
            contrastTable(result.primary)),
        React.createElement(Card, { className: "table-card" },
            React.createElement("h2", null, "Repeated-exposure comparisons"),
            React.createElement("p", { className: "muted" },
                result.settings.supplementary,
                "."),
            contrastTable(result.supplementary)),
        React.createElement(Card, { className: "table-card" },
            React.createElement("h2", null, "Reported disclosure recognition"),
            React.createElement("p", { className: "muted" },
                result.settings.recognition,
                ". Reports of AI wording in Condition C count as false reports."),
            React.createElement(DataTable, { columns: ["Contrast", "Recognized / total (left)", "Recognized / total (right)", "Holm p", "Evidence"], rows: result.categorical.map(r => [r.contrast, ...r.counts.map(group => group[0] + " / " + (group[0] + group[1])),
                    format(r.p_adjusted, 3), r.interpretation]) })));
}
