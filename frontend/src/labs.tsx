import React, { useEffect, useState } from "react";
import { Brain, FlaskConical, Play } from "lucide-react";
import { api, datasetLabels, errorText, format, humanize, labels, type Mode, type Outcome, outcomes, post, type Variant } from "./api.js";
import { Bars, ScatterPlot } from "./charts.js";
import { Alert, Button, Card, DataTable, Empty } from "./ui.js";

type Metrics = { mae: number; rmse: number; r2: number | null };
type Evaluation = {
  selected: string; comparison: { model: string; cv_mae: number; cv_sd: number }[];
  holdout: Metrics; baseline: Metrics; prediction_enabled: boolean; absolute_error_p90: number;
  importance: { feature: string; delta_mae: number }[];
  points: { actual: number; predicted: number; residual: number }[];
};
type Run = {
  id: string; trained: string; metrics: {
    participants: number; rows: number; train_participants: number; test_participants: number; folds: number;
    variants: Record<Variant, { features: string[]; targets: Record<Outcome, Evaluation> }>;
  };
};
type RowOption = { exposure_id: string; category: string; condition: string; position: number };
type PredictionResult = {
  model_version: string;
  outcomes: Partial<Record<Outcome, { estimate: number; holdout_p90_error: number }>>;
  actual: Record<Outcome, number> | null;
};
const variants: Record<Variant, string> = { behavioural: "Behavioural only", enhanced: "Enhanced with awareness" };

export function LearningLab({ mode, categories, rows, minimum, participants }: {
  mode: Mode; categories: string[]; rows: RowOption[]; minimum: number; participants: number;
}) {
  const [history, setHistory] = useState<Run[]>([]);
  const [runId, setRunId] = useState("");
  const [variant, setVariant] = useState<Variant>("behavioural");
  const [target, setTarget] = useState<Outcome>("trust");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const query = "?mode=" + mode;
  useEffect(() => {
    const controller = new AbortController();
    api<{ history: Run[] }>("/research/models" + query, { signal: controller.signal }).then(result => {
      setHistory(result.history); setRunId(result.history[0]?.id || "");
    }).catch(err => { if (!controller.signal.aborted) setError(errorText(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query]);
  async function train() {
    setBusy(true); setError("");
    try {
      const result = await api<Run>("/research/train" + query, { method: "POST" });
      setHistory(current => [result, ...current]); setRunId(result.id);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  const run = history.find(item => item.id === runId);
  const evaluation = run?.metrics.variants[variant].targets[target];
  const threshold = mode === "synthetic" ? 60 : minimum;
  const assay = datasetLabels[mode];
  return <>
    <Card className="table-card lab-banner"><span className="detail-icon"><Brain size={22} /></span>
      <div><h2>Grouped model training</h2>
        <p>{participants} complete participants · {participants * 2} exposures · minimum {threshold} participants</p></div>
      <Button onClick={() => void train()} disabled={busy || loading || participants < threshold}><Play size={16} /> {busy ? "Training models…" : "Train models"}</Button>
    </Card>
    {error && <Alert error>{error}</Alert>}
    {busy && <Alert>Running five-fold grouped validation and evaluating the selected models on held-out participants.</Alert>}
    {!loading && !history.length && <Alert>{participants < threshold
      ? `Model not trained – insufficient ${mode === "research" ? "research" : "demo"} data.`
      : "No model has been trained for this dataset. Start a training run to evaluate the candidate regressors."}</Alert>}
    <Card className="table-card"><div className="card-head"><div><h2>Available features</h2><p>The behavioural model uses pre-questionnaire data. The enhanced model adds AI familiarity and awareness.</p></div></div>
      <div className="feature-list">{(run?.metrics.variants[variant].features ?? [
        "active_view_ms", "total_view_ms", "menu_opened", "menu_click_count", "first_menu_ms",
        "disclosure_visible_ms", "product_details_clicks", "buy_clicked", "buy_click_count", "first_product_ms",
        "image_interactions", "scroll_count", "scroll_depth", "interaction_count", "condition", "position", "category",
      ]).map(key => <span className="tag" key={key}>{humanize(key)}</span>)}</div>
    </Card>
    {run && evaluation && <><Card className="filters lab-filters">
      <label>Model version<select className="input" value={runId} onChange={event => setRunId(event.target.value)}>
        {history.map(r => <option key={r.id} value={r.id}>{new Date(r.trained).toLocaleString("en-IN")} · {r.id.slice(0, 8)}</option>)}
      </select></label>
      <label>Feature set<select className="input" value={variant} onChange={event => setVariant(event.target.value as Variant)}>
        {Object.entries(variants).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
      </select></label>
      <label>Outcome<select className="input" value={target} onChange={event => setTarget(event.target.value as Outcome)}>
        {outcomes.map(k => <option key={k} value={k}>{labels[k]}</option>)}
      </select></label>
    </Card>
    <div className="lab-metrics">
      <Card><small>Holdout MAE</small><strong>{format(evaluation.holdout.mae, 3)}</strong><span>Baseline {format(evaluation.baseline.mae, 3)}</span></Card>
      <Card><small>Holdout RMSE</small><strong>{format(evaluation.holdout.rmse, 3)}</strong><span>Baseline {format(evaluation.baseline.rmse, 3)}</span></Card>
      <Card><small>Holdout R²</small><strong>{format(evaluation.holdout.r2, 3)}</strong><span>Baseline {format(evaluation.baseline.r2, 3)}</span></Card>
    </div>
    <Card className="table-card"><h2>Model comparison</h2>
      <p className="muted">{run.metrics.folds} grouped folds · {run.metrics.train_participants} training participants · {run.metrics.test_participants} unseen holdout participants</p>
      <DataTable columns={["Regressor", "Mean validation MAE", "Fold SD", "Selection"]} rows={evaluation.comparison.map(c =>
        [c.model, format(c.cv_mae, 3), format(c.cv_sd, 3), c.model === evaluation.selected ? <span className="tag tag-complete">Selected</span> : "—"])} />
      <p className="muted">{evaluation.prediction_enabled ? "Prediction enabled for this outcome." :
        "Prediction is unavailable for this outcome because the selected model did not outperform the mean baseline in both evaluation stages."}</p>
    </Card>
    <div className="chart-grid">
      <ScatterPlot title="Actual versus predicted" detail={assay + " · grouped participant holdout"} rows={evaluation.points} x="actual" y="predicted" labelX="Actual score" labelY="Predicted score" outcome reference />
      <ScatterPlot title="Holdout residuals" detail={assay + " · actual score minus prediction"} rows={evaluation.points} x="predicted" y="residual" labelX="Predicted score" labelY="Residual" outcome residual />
    </div>
    <Bars title="Permutation importance" detail={assay + " · change in holdout MAE when a feature is shuffled"} x="feature"
      rows={evaluation.importance.slice(0, 6).map(p => ({ ...p, feature: p.feature.replaceAll("_", " ").replace("view ms", "view") }))}
      series={[{ key: "delta_mae", label: "Change in MAE" }]} />
    <PredictionPanel key={variant + history[0]?.id} mode={mode} variant={variant} categories={categories} rows={rows}
      enabled={Boolean(history[0] && Object.values(history[0].metrics.variants[variant].targets).some(item => item.prediction_enabled))} />
    </>}
  </>;
}

const numbers = [
  ["active_view_ms", "Active viewing (ms)"], ["total_view_ms", "Total viewing (ms)"],
  ["menu_click_count", "Menu openings"], ["first_menu_ms", "First menu click (ms)"],
  ["disclosure_visible_ms", "Disclosure visible (ms)"], ["product_details_clicks", "Product detail clicks"],
  ["buy_click_count", "Simulated purchase clicks"], ["first_product_ms", "First product click (ms)"],
  ["image_interactions", "Image interactions"], ["scroll_count", "Scroll events"],
  ["scroll_depth", "Maximum scroll depth (0–1)"], ["interaction_count", "Total interactions"],
];

function PredictionPanel({ mode, variant, categories, rows, enabled }: {
  mode: Mode; variant: Variant; categories: string[]; rows: RowOption[]; enabled: boolean;
}) {
  const [method, setMethod] = useState("session");
  const [exposure, setExposure] = useState("");
  const [values, setValues] = useState<Record<string, string>>({ position: "1", condition: "A", category: categories[0] || "" });
  const [prediction, setPrediction] = useState<PredictionResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = (key: string, value: string) => setValues(v => ({ ...v, [key]: value }));
  async function predict(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setPrediction(undefined);
    const payload = method === "session" ? { variant, exposure_id: exposure } : {
      variant, condition: values.condition, category: values.category, position: Number(values.position),
      ...Object.fromEntries(numbers.filter(([k]) => values[k] !== undefined && values[k] !== "").map(([k]) => [k, Number(values[k])])),
      menu_opened: values.menu_click_count ? Number(values.menu_click_count) > 0 : null,
      buy_clicked: values.buy_click_count ? Number(values.buy_click_count) > 0 : null,
      ...(variant === "enhanced" ? { ai_familiarity: Number(values.ai_familiarity), ai_origin: values.ai_origin,
        noticed: values.noticed, recognition: values.noticed === "yes" ? values.recognition : null } : {}),
    };
    try { setPrediction(await api<PredictionResult>("/research/predict?mode=" + mode, post(payload))); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  const select = (label: string, field: string, options: [string, string][]) =>
    <label>{label}<select className="input" value={values[field] || ""} onChange={event => change(field, event.target.value)} required>
      <option value="" disabled>Choose one</option>{options.map(([key, caption]) => <option value={key} key={key}>{caption}</option>)}
    </select></label>;
  return <Card className="table-card"><h2>Prediction sandbox</h2>
    <p className="muted">Estimates of self-reported ratings using the latest saved {variants[variant].toLowerCase()} model for this dataset.</p>
    {enabled ? <form className="stack" onSubmit={predict}>
      <label>Prediction input<select className="input" value={method} onChange={e => { setMethod(e.target.value); setPrediction(undefined); }}>
        <option value="session">Recorded exposure</option><option value="manual">Manual parameters</option>
      </select></label>
      {method === "session" ? <label>Exposure<select className="input" value={exposure} onChange={e => setExposure(e.target.value)} required>
        <option value="">Choose an exposure</option>{rows.map(row => <option value={row.exposure_id} key={row.exposure_id}>
          {row.exposure_id.slice(0, 26)} · {row.category} · {row.condition} · Ad {row.position}
        </option>)}
      </select></label> : <>
        <p className="muted">Leave unmeasured values blank. Enter times in milliseconds.</p>
        <div className="manual-grid">
          {select("Condition", "condition", [["A", "A · Visible"], ["B", "B · Menu"], ["C", "C · None"]])}
          {select("Presentation order", "position", [["1", "First ad"], ["2", "Second ad"]])}
          {select("Product category", "category", categories.map(c => [c, c]))}
          {numbers.map(([key, caption]) => <label key={key}>{caption}<input className="input" type="number" min="0" max={key === "scroll_depth" ? 1 : undefined}
            step={key === "scroll_depth" ? .01 : 1} value={values[key] || ""} onChange={e => change(key, e.target.value)} /></label>)}
          {variant === "enhanced" && <>
            <label>AI familiarity (1–5)<input className="input" type="number" min={1} max={5} value={values.ai_familiarity || ""} onChange={e => change("ai_familiarity", e.target.value)} required /></label>
            {select("Believes ad used AI", "ai_origin", [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]])}
            {select("Noticed origin information", "noticed", [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]])}
            {values.noticed === "yes" && select("Recognized wording", "recognition", [["ai", "AI was used"], ["other", "Something else"], ["not_sure", "Not sure"]])}
          </>}
        </div>
      </>}
      <Button type="submit" disabled={busy}><FlaskConical size={16} /> {busy ? "Estimating…" : "Estimate scores"}</Button>
    </form> : <Empty>No outcome from the latest version is eligible for prediction.</Empty>}
    {error && <Alert error>{error}</Alert>}
    {prediction && <>
      <DataTable columns={["Outcome", "Predicted / 5", "Actual / 5", "90th percentile holdout absolute error"]}
        rows={outcomes.map(key => [labels[key], format(prediction.outcomes[key]?.estimate),
          format(prediction.actual?.[key]), format(prediction.outcomes[key]?.holdout_p90_error)])} />
      <p className="muted">Holdout errors describe past held-out cases. They do not provide a case-specific prediction interval.</p>
    </>}
  </Card>;
}

type Contrast = {
  outcome: Outcome; contrast: string; difference: number; ci: [number, number];
  hedges_g: number | null; p_adjusted: number; interpretation: string;
};
type Statistics = {
  descriptive: { outcome: Outcome; condition: string; n: number; mean: number | null; sd: number | null; ci: number[] | null }[];
  alpha: Record<Outcome, number | null>;
  primary: Contrast[]; supplementary: Contrast[];
  categorical: { contrast: string; counts: number[][]; p_adjusted: number; interpretation: string }[];
  notes: string[]; settings: Record<string, string | number>;
};

export function StatisticalLab({ mode }: { mode: Mode }) {
  const [result, setResult] = useState<Statistics>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<Statistics>("/research/statistics?mode=" + mode, { signal: controller.signal }).then(setResult)
      .catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    return () => controller.abort();
  }, [mode]);
  if (error) return <Alert error>{error}</Alert>;
  if (!result) return <Alert>Calculating statistics…</Alert>;
  const interval = (ci: number[] | null) => ci ? ci.map(n => format(n)).join(" to ") : "—";
  const contrastTable = (rows: Contrast[]) => <DataTable columns={["Outcome", "Contrast", "Difference", "95% CI", "Hedges’ g", "Holm p", "Evidence"]}
    rows={rows.map(r => [labels[r.outcome], r.contrast, format(r.difference), interval(r.ci), format(r.hedges_g), format(r.p_adjusted, 3), r.interpretation])} />;
  return <>
    {result.notes.map(note => <Alert key={note}>{note}</Alert>)}
    <div className="chart-grid">
      <Card className="table-card"><h2>First-exposure descriptive statistics</h2>
        <DataTable columns={["Outcome", "Condition", "n", "Mean", "SD", "95% CI"]} rows={result.descriptive.map(r =>
          [labels[r.outcome], r.condition, r.n, format(r.mean), format(r.sd), interval(r.ci)])} />
      </Card>
      <Card className="table-card"><h2>Scale reliability</h2><p className="muted">Cronbach’s alpha for first-exposure responses.</p>
        <DataTable columns={["Outcome", "Cronbach’s alpha"]} rows={outcomes.map(key => [labels[key], format(result.alpha[key], 3)])} />
      </Card>
    </div>
    <Card className="table-card"><h2>Primary comparisons</h2><p className="muted">{result.settings.primary}. Hedges’ g is an unadjusted standardized difference.</p>
      {contrastTable(result.primary)}</Card>
    <Card className="table-card"><h2>Repeated-exposure comparisons</h2><p className="muted">{result.settings.supplementary}.</p>
      {contrastTable(result.supplementary)}</Card>
    <Card className="table-card"><h2>Reported disclosure recognition</h2><p className="muted">{result.settings.recognition}. Reports of AI wording in Condition C count as false reports.</p>
      <DataTable columns={["Contrast", "Recognized / total (left)", "Recognized / total (right)", "Holm p", "Evidence"]}
        rows={result.categorical.map(r => [r.contrast, ...r.counts.map(group => group[0] + " / " + (group[0] + group[1])),
          format(r.p_adjusted, 3), r.interpretation])} /></Card>
  </>;
}
