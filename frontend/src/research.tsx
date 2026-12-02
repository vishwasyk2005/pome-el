import React, { useEffect, useState } from "react";
import { Activity, BarChart3, BookOpen, Brain, ClipboardList, Database, Download, Eye, FlaskConical, LayoutDashboard, LockKeyhole, LogOut, Menu, Moon, RotateCcw, Settings, ShoppingBag, Sun, Target, Users, X } from "lucide-react";
import { api, type Condition, conditionLabels, datasetLabels, errorText, format, humanize, labels, type Mode, type Protocol, outcomes, percent, post, RequestError, storage } from "./api.js";
import { Bars, ScatterPlot } from "./charts.js";
import { LearningLab, StatisticalLab } from "./labs.js";
import { Alert, Button, Card, DataTable, Logo } from "./ui.js";

type ExposureRow = Record<string, string | number | boolean | null> & {
  participant_id: string; exposure_id: string; condition: Condition; category: string; position: number;
  active_view_ms: number | null; trust: number; authenticity: number; purchase: number;
};
type Summary = Record<string, number | string | null> & {
  n: number; trust: number | null; authenticity: number | null; purchase: number | null;
  recognized: number | null; menu_rate: number | null; buy_rate: number | null; active_ms: number | null;
};
type Dashboard = {
  totals: { participants: number; completed: number; exposures: number; completion_rate: number | null };
  filtered: Summary;
  by_condition: (Summary & { condition: Condition })[];
  rows: ExposureRow[];
  participants: { id: string; status: string; created: string }[];
  balance: {
    pairs: { pair: string; assignments: number }[];
    cells: { ad_id: string; position: number; condition: string; assignments: number }[];
  };
  minimum: number;
};
const menu = [
  ["Overview", LayoutDashboard], ["Participants", Users], ["Advertisement experiments", FlaskConical],
  ["Behavioural analytics", Activity], ["Consumer trust analysis", Eye], ["Purchase intention analysis", ShoppingBag],
  ["Machine learning lab", Brain], ["Statistical analysis", BarChart3], ["Business insights", Target],
  ["Dataset management", Database], ["Reports", BookOpen], ["Settings", Settings],
] as const;
type Page = typeof menu[number][0];
const filtersInitial = { condition: "", category: "", position: "", date_from: "", date_to: "" };
const conditions: Condition[] = ["A", "B", "C"];
const filterPages: Page[] = ["Overview", "Behavioural analytics", "Consumer trust analysis", "Purchase intention analysis", "Business insights"];

export function ResearchPortal() {
  const [mode, setMode] = useState<Mode>("research");
  const [page, setPage] = useState<Page>("Overview");
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(storage.read("adlab-dark", false));
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, refresh] = useState(0);
  const [filters, setFilters] = useState(filtersInitial);
  const [data, setData] = useState<Dashboard>();
  const [protocol, setProtocol] = useState<Protocol>();
  const [loading, setLoading] = useState(true);
  const hasFilters = filterPages.includes(page);
  useEffect(() => {
    api<Protocol>("/protocol").then(setProtocol).catch(err => setError(errorText(err)));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ mode });
    if (hasFilters) Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value); });
    setLoading(true); setData(undefined);
    api<Dashboard>("/research/dashboard?" + query, { signal: controller.signal }).then(result => {
      setData(result); setLoggedIn(true); setError("");
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof RequestError && err.status === 401) setLoggedIn(false);
      else setError(errorText(err));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [mode, filters, version, hasFilters]);
  async function authorize(event: React.FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try { await api("/research/login", post({ password })); setPassword(""); refresh(i => i + 1); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function logout() {
    await api("/research/logout", { method: "POST" });
    setLoggedIn(false); setData(undefined); refresh(i => i + 1);
  }
  function theme() {
    storage.write("adlab-dark", !dark); setDark(!dark);
  }
  function move(next: Page) {
    setPage(next); setMobile(false); window.scrollTo(0, 0);
  }
  if (!loggedIn) return <div className="study-page login-page">
    <header className="site-nav"><Logo /></header>
    <main className="login-shell"><Card className="study-panel"><span className="detail-icon"><LockKeyhole size={23} /></span><h1>Researcher login</h1>
      <p>Sign in to manage the study and view experimental data.</p>
      {loggedIn === undefined && loading && <Alert>Checking session…</Alert>}
      <form className="stack" onSubmit={authorize}><label>Password<input value={password} onChange={e => setPassword(e.target.value)} type="password" className="input" autoComplete="current-password" required /></label>
        {error && <Alert error>{error}</Alert>}<Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
    </Card></main>
  </div>;
  return <div className={`dashboard ${dark ? "dark" : ""}`}>
    {mobile && <button className="nav-scrim" onClick={() => setMobile(false)} aria-label="Close navigation" />}
    <aside className={`dashboard-sidebar ${mobile ? "open" : ""}`}>
      <div className="sidebar-head"><Logo /><Button className="sidebar-close icon-button" variant="ghost" onClick={() => setMobile(false)} aria-label="Close navigation"><X size={18} /></Button></div>
      <span className="sidebar-label">RESEARCH STUDIO</span>
      <nav aria-label="Research sections">{menu.map(([title, Icon]) => <button key={title} className={page === title ? "selected" : ""}
        onClick={() => move(title)} aria-current={page === title ? "page" : undefined}><Icon size={18} /><span>{title}</span></button>)}</nav>
      <div className="sidebar-foot"><FlaskConical size={18} /><div><b>Advertising study</b><small>PoME × CS–CD</small></div></div>
    </aside>
    <div className="dashboard-main">
      <header className="dashboard-header">
        <div><Button className="mobile-nav icon-button" variant="ghost" aria-label="Open navigation" onClick={() => setMobile(!mobile)}><Menu size={22} /></Button><span>Research workspace</span></div>
        <div className="dashboard-header-actions">
          <select className="input dataset-picker" aria-label="Dataset" value={mode} onChange={e => { setFilters(filtersInitial); setMode(e.target.value as Mode); }}>
            {Object.entries(datasetLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select>
          <Button className="icon-button" variant="ghost" onClick={theme} aria-label={dark ? "Use light mode" : "Use dark mode"}>{dark ? <Sun size={19} /> : <Moon size={19} />}</Button>
          <Button className="icon-button" variant="ghost" onClick={() => void logout().catch(err => setError(errorText(err)))} aria-label="Log out"><LogOut size={19} /></Button>
        </div>
      </header>
      <main className="dashboard-content">
        <div className="dashboard-heading"><div><h1>{page}</h1><p>{descriptions[page]}</p></div>
          <Button variant="outline" onClick={() => refresh(v => v + 1)}><RotateCcw size={15} /> Refresh</Button>
        </div>
        {mode !== "research" && <div className="dataset-notice">{mode === "synthetic"
          ? "Synthetic demonstration. Simulated records and model evaluations are for demonstration only."
          : "Recorded demo sessions. These responses are excluded from the research dataset."}</div>}
        {hasFilters && <Card className="filters">
          <label>Condition<select className="input" value={filters.condition} onChange={e => setFilters({ ...filters, condition: e.target.value })}>
            <option value="">All conditions</option>{conditions.map(c => <option key={c} value={c}>{c} · {conditionLabels[c]}</option>)}
          </select></label>
          <label>Product<select className="input" value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value })}>
            <option value="">All products</option>{protocol?.categories.map(c => <option key={c}>{c}</option>)}
          </select></label>
          <label>Ad order<select className="input" value={filters.position} onChange={e => setFilters({ ...filters, position: e.target.value })}>
            <option value="">Both ads</option><option value="1">First ad</option><option value="2">Second ad</option>
          </select></label>
          <label>From<input className="input" type="date" value={filters.date_from} onChange={e => setFilters({ ...filters, date_from: e.target.value })} /></label>
          <label>To<input className="input" type="date" value={filters.date_to} onChange={e => setFilters({ ...filters, date_to: e.target.value })} /></label>
          <Button variant="ghost" onClick={() => setFilters(filtersInitial)}>Reset</Button>
        </Card>}
        {error && <Alert error>{error}</Alert>}
        {loading && <Alert>Loading workspace…</Alert>}
        {data && <Workspace key={mode + page} data={data} mode={mode} page={page} protocol={protocol} />}
      </main>
    </div>
  </div>;
}

const descriptions: Record<Page, string> = {
  "Overview": "Study participation and outcomes across disclosure conditions.",
  "Participants": "Anonymous study sessions and completion status.",
  "Advertisement experiments": "Inspect the assigned disclosure sequences and product allocation.",
  "Behavioural analytics": "See what participants did while the advertisements were on screen.",
  "Consumer trust analysis": "Explore actual questionnaire outcomes and their relationship to observed behaviour.",
  "Purchase intention analysis": "Compare self-reported purchase intention and simulated purchase clicks.",
  "Machine learning lab": "Train grouped regression models and inspect their performance on held-out participants.",
  "Statistical analysis": "Compare questionnaire outcomes using first-exposure and repeated-exposure analyses.",
  "Business insights": "Compare measured responses and explore their possible business implications.",
  "Dataset management": "Download anonymized exposure data, questionnaires and allocation records.",
  "Reports": "Export this dataset’s analyses, model evaluation and research summary.",
  "Settings": "Review the active study protocol and stimulus catalogue.",
};

const exportLink = (kind: string, mode: Mode) => `/api/research/export/${kind}?mode=${mode}`;
function Workspace({ page, data, mode, protocol }: { page: Page; data: Dashboard; mode: Mode; protocol?: Protocol }) {
  const label = datasetLabels[mode];
  const group = data.by_condition;
  if (page === "Overview") {
    const totals = data.totals;
    const summary = data.filtered;
    return <>
      {mode === "research" && !totals.participants && <Alert>No research participants yet. Select Synthetic demonstration to explore a populated workspace.</Alert>}
      <div className="metric-grid">
        <Metric icon={Users} caption="Participants" value={format(totals.participants, 0)} detail="All enrolled sessions" />
        <Metric icon={ClipboardList} caption="Completed studies" value={format(totals.completed, 0)} detail={`${percent(totals.completion_rate)} completion rate`} />
        <Metric icon={Eye} caption="Rated exposures" value={format(totals.exposures, 0)} detail="Completed sessions" />
        <Metric icon={Target} caption="Mean trust" value={format(summary.trust)} detail="Out of 5 · filtered" />
      </div>
      <div className="chart-grid">
        <Bars title="Outcomes by condition" detail={label} rows={group} x="condition" series={outcomes.map(key => ({ key, label: labels[key] }))} domain={[0, 5]} />
        <Bars title="Disclosure recognition and menu use" detail={label + " · C recognition is a false report"} rows={group} x="condition"
          series={[{ key: "recognized", label: "Reported recognition" }, { key: "menu_rate", label: "Menu opened" }]} domain={[0, 1]} rate />
      </div>
      <div className="metric-grid">
        <Metric icon={Eye} caption="Mean authenticity" value={format(summary.authenticity)} detail="Out of 5 · filtered" />
        <Metric icon={ShoppingBag} caption="Mean purchase intention" value={format(summary.purchase)} detail="Out of 5 · filtered" />
        <Metric icon={Activity} caption="Mean active viewing" value={summary.active_ms == null ? "—" : format(summary.active_ms / 1000, 1) + " s"} detail="Active tab and ad in view" />
        <Metric icon={Target} caption="Reported recognition" value={percent(summary.recognized)} detail={`Menu opening rate ${percent(summary.menu_rate)}`} />
      </div>
    </>;
  }
  if (page === "Participants") return <People participants={data.participants} />;
  if (page === "Advertisement experiments") return <>
    <Bars title="Assigned disclosure sequences" detail={label + " · includes incomplete sessions"} rows={data.balance.pairs} x="pair" series={[{ key: "assignments", label: "Assignments" }]} />
    <Card className="table-card"><h2>Product allocation by order and disclosure</h2><DataTable columns={["Product", "Order", "Condition", "Assignments"]}
      rows={data.balance.cells.map(r => [humanize(r.ad_id), r.position, r.condition, r.assignments])} /></Card>
  </>;
  if (page === "Behavioural analytics") {
    const bins = [[0, 10], [10, 20], [20, 30], [30, 45], [45, 60], [60, Infinity]];
    const times = data.rows.flatMap(row => row.active_view_ms === null ? [] : [row.active_view_ms / 1000]);
    const distribution = times.length ? bins.map(([a, b]) => ({ time: b === Infinity ? "60+ s" : a + "–" + b + " s", count: times.filter(n => n >= a && n < b).length })) : [];
    return <div className="chart-grid">
      <Bars title="Active viewing distribution" detail={label} rows={distribution} x="time" series={[{ key: "count", label: "Exposures" }]} />
      <Bars title="Menu opening by disclosure condition" detail={label} rows={group} x="condition" series={[{ key: "menu_rate", label: "Menu opened" }]} domain={[0, 1]} rate />
      <ScatterPlot title="Viewing time and trust" detail={label} rows={data.rows.map(r => ({ ...r, seconds: r.active_view_ms == null ? null : r.active_view_ms / 1000 }))}
        x="seconds" y="trust" labelX="Active viewing (s)" labelY="Trust" />
      <ScatterPlot title="Menu openings and trust" detail={label} rows={data.rows} x="menu_click_count" y="trust" labelX="Menu openings" labelY="Trust" />
    </div>;
  }
  if (page === "Consumer trust analysis") {
    const categories = (protocol?.categories || []).map(category => ({
      category: category.replace("Wireless ", ""), ...means(data.rows.filter(r => r.category === category)),
    }));
    const order = [1, 2].map(position => ({ order: position === 1 ? "First ad" : "Second ad",
      ...means(data.rows.filter(row => row.position === position)) }));
    return <div className="chart-grid">
      <Bars title="Trust and authenticity by condition" detail={label} rows={group} x="condition"
        series={[{ key: "trust", label: "Trust" }, { key: "authenticity", label: "Authenticity" }]} domain={[0, 5]} />
      <ScatterPlot title="AI familiarity and trust" detail={label} rows={data.rows} x="ai_familiarity" y="trust" labelX="AI familiarity" labelY="Trust" outcome />
      <Bars title="Trust by product category" detail={label} rows={categories} x="category" series={[{ key: "trust", label: "Trust" }]} domain={[0, 5]} />
      <Bars title="First versus second exposure" detail={label} rows={order} x="order" series={outcomes.map(key => ({ key, label: labels[key] }))} domain={[0, 5]} />
    </div>;
  }
  if (page === "Purchase intention analysis") return <div className="chart-grid">
    <Bars title="Purchase intention by condition" detail={label} rows={group} x="condition" series={[{ key: "purchase", label: "Purchase intention" }]} domain={[0, 5]} />
    <Bars title="Simulated purchase interaction" detail={label} rows={group} x="condition" series={[{ key: "buy_rate", label: "Simulated purchase click" }]} domain={[0, 1]} rate />
  </div>;
  if (page === "Statistical analysis") return <StatisticalLab mode={mode} />;
  if (page === "Machine learning lab") return <LearningLab mode={mode} categories={protocol?.categories || []} rows={data.rows} minimum={data.minimum} participants={data.totals.completed} />;
  if (page === "Business insights") return <Business byCondition={group} />;
  if (page === "Dataset management") return <ExportCards mode={mode} items={[
    ["complete", "Complete anonymized dataset", "One row per completed exposure with ratings and behavioural measures.", "CSV"],
    ["behaviour", "Behavioural data", "Recorded interaction events. Synthetic mode exports behavioural summaries.", "CSV"],
    ["questionnaire", "Questionnaire responses", "Individual responses, response timing and calculated scores.", "CSV"],
    ["assignments", "Assignment summary", "Allocation counts by condition, advertisement and presentation order.", "CSV"],
    ["dictionary", "Data dictionary", "Variable definitions, study protocol, disclosure wording and catalogue.", "JSON"],
    ["synthetic", "Synthetic sample dataset", "A reproducible demonstration dataset with 120 synthetic participants.", "CSV"],
  ]} />;
  if (page === "Reports") return <ExportCards mode={mode} items={[
    ["report", "Study summary", "Measured outcomes, available comparisons and analysis settings.", "PDF"],
    ["statistics", "Statistical analysis", "Descriptive summaries, reliability and available model contrasts.", "JSON"],
    ["models", "Machine learning evaluation", "Saved model versions, feature sets and holdout metrics.", "JSON"],
  ]} />;
  return <Card className="table-card"><h2>Study protocol</h2>
    <DataTable columns={["Setting", "Value"]} rows={[
      ["Protocol version", protocol?.protocol || "—"], ["Research eligibility", protocol ? `India residents, adults aged ${protocol.age.join("–")}` : "—"],
      ["Allocation", "Two products with two disclosure conditions in randomized blocks"],
      ["Rating scale", "1 (strongly disagree) to 5 (strongly agree)"], ["AI awareness", "Collected after both ads are rated"],
    ]} />
    <h2 className="mt-6">Advertisement assets</h2><div className="catalogue">{["headphones", "watch", "bottle", "sneakers", "backpack", "speaker"].map((id, i) =>
      <div key={id}><img src={`/study-assets/products/${id}.jpg`} alt="" /><strong>{protocol?.categories[i] || humanize(id)}</strong></div>)}</div>
  </Card>;
}

const means = (rows: ExposureRow[]) => Object.fromEntries(outcomes.map(key =>
  [key, rows.length ? rows.reduce((sum, row) => sum + row[key], 0) / rows.length : null]));

function Metric({ icon: Icon, caption, value, detail }: { icon: typeof Activity; caption: string; value: string; detail: string }) {
  return <Card className="metric"><div><span>{caption}</span><span className="metric-icon"><Icon size={18} /></span></div><strong>{value}</strong><small>{detail}</small></Card>;
}

function People({ participants }: { participants: Dashboard["participants"] }) {
  const [page, setPage] = useState(0);
  const max = Math.max(0, Math.ceil(participants.length / 20) - 1);
  return <Card className="table-card"><DataTable columns={["Participant ID", "Status", "Enrolled"]}
    rows={participants.slice(page * 20, page * 20 + 20).map(p =>
      [<code>{p.id}</code>, <span className={`tag ${p.status === "complete" ? "tag-complete" : ""}`}>{humanize(p.status)}</span>,
       new Date(p.created).toLocaleString("en-IN")])} />
    {participants.length > 20 && <div className="inline-actions pagination"><Button variant="outline" disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</Button>
      <span>Page {page + 1} of {max + 1}</span><Button variant="outline" disabled={page >= max} onClick={() => setPage(p => p + 1)}>Next</Button></div>}
  </Card>;
}

function ExportCards({ mode, items }: { mode: Mode; items: [string, string, string, string][] }) {
  return <div className="export-grid">{items.map(([kind, title, detail, type]) => <Card className="export-card" key={kind}>
    <span className="detail-icon"><Download size={20} /></span><h2>{title}</h2><p>{detail}</p>
    <a className="button button-outline" href={exportLink(kind, mode)}>Download {type}</a>
  </Card>)}</div>;
}

function Business({ byCondition }: { byCondition: Dashboard["by_condition"] }) {
  const c = byCondition.find(row => row.condition === "C");
  const delta = (value: number | null, base: number | null | undefined, rate = false) => value == null || base == null ? "—" :
    (value - base > 0 ? "+" : "") + format((value - base) * (rate ? 100 : 1)) + (rate ? " pp" : "");
  return <><Card className="table-card"><h2>Measured differences against no disclosure</h2>
    <DataTable columns={["Condition", "Exposures", "Trust", "Authenticity", "Purchase intention", "Simulated purchase rate"]}
      rows={byCondition.map(row => [row.condition + " · " + conditionLabels[row.condition], row.n, delta(row.trust, c?.trust),
        delta(row.authenticity, c?.authenticity), delta(row.purchase, c?.purchase), delta(row.buy_rate, c?.buy_rate, true)])} />
    <p className="muted">These are descriptive differences. Use Statistical analysis to assess the evidence for differences in ratings.</p>
    </Card>
    <Card className="table-card"><h2>Potential business impact</h2>
      <ol className="impact-steps">{["AI disclosure", "Consumer awareness", "Trust and authenticity", "Purchase intention", "Potential sales impact", "Potential profitability impact"].map(x => <li key={x}>{x}</li>)}</ol>
      <p className="muted">The study measures ratings and simulated purchase actions. Estimating actual sales or profitability would require transaction and cost data.</p>
    </Card></>;
}
