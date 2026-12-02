import React, { useEffect, useState } from "react";
import { Activity, BarChart3, BookOpen, Brain, ClipboardList, Database, Download, Eye, FlaskConical, LayoutDashboard, LockKeyhole, LogOut, Menu, Moon, RotateCcw, Settings, ShoppingBag, Sun, Target, Users, X } from "lucide-react";
import { api, conditionLabels, datasetLabels, errorText, format, humanize, labels, outcomes, percent, post, RequestError, storage } from "./api.js";
import { Bars, ScatterPlot } from "./charts.js";
import { LearningLab, StatisticalLab } from "./labs.js";
import { Alert, Button, Card, DataTable, Logo } from "./ui.js";
const menu = [
    ["Overview", LayoutDashboard], ["Participants", Users], ["Advertisement experiments", FlaskConical],
    ["Behavioural analytics", Activity], ["Consumer trust analysis", Eye], ["Purchase intention analysis", ShoppingBag],
    ["Machine learning lab", Brain], ["Statistical analysis", BarChart3], ["Business insights", Target],
    ["Dataset management", Database], ["Reports", BookOpen], ["Settings", Settings],
];
const filtersInitial = { condition: "", category: "", position: "", date_from: "", date_to: "" };
const conditions = ["A", "B", "C"];
const filterPages = ["Overview", "Behavioural analytics", "Consumer trust analysis", "Purchase intention analysis", "Business insights"];
export function ResearchPortal() {
    const [mode, setMode] = useState("research");
    const [page, setPage] = useState("Overview");
    const [mobile, setMobile] = useState(false);
    const [dark, setDark] = useState(storage.read("adlab-dark", false));
    const [loggedIn, setLoggedIn] = useState();
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [version, refresh] = useState(0);
    const [filters, setFilters] = useState(filtersInitial);
    const [data, setData] = useState();
    const [protocol, setProtocol] = useState();
    const [loading, setLoading] = useState(true);
    const hasFilters = filterPages.includes(page);
    useEffect(() => {
        api("/protocol").then(setProtocol).catch(err => setError(errorText(err)));
    }, []);
    useEffect(() => {
        const controller = new AbortController();
        const query = new URLSearchParams({ mode });
        if (hasFilters)
            Object.entries(filters).forEach(([key, value]) => { if (value)
                query.set(key, value); });
        setLoading(true);
        setData(undefined);
        api("/research/dashboard?" + query, { signal: controller.signal }).then(result => {
            setData(result);
            setLoggedIn(true);
            setError("");
        }).catch(err => {
            if (controller.signal.aborted)
                return;
            if (err instanceof RequestError && err.status === 401)
                setLoggedIn(false);
            else
                setError(errorText(err));
        }).finally(() => { if (!controller.signal.aborted)
            setLoading(false); });
        return () => controller.abort();
    }, [mode, filters, version, hasFilters]);
    async function authorize(event) {
        event.preventDefault();
        setError("");
        setBusy(true);
        try {
            await api("/research/login", post({ password }));
            setPassword("");
            refresh(i => i + 1);
        }
        catch (err) {
            setError(errorText(err));
        }
        finally {
            setBusy(false);
        }
    }
    async function logout() {
        await api("/research/logout", { method: "POST" });
        setLoggedIn(false);
        setData(undefined);
        refresh(i => i + 1);
    }
    function theme() {
        storage.write("adlab-dark", !dark);
        setDark(!dark);
    }
    function move(next) {
        setPage(next);
        setMobile(false);
        window.scrollTo(0, 0);
    }
    if (!loggedIn)
        return React.createElement("div", { className: "study-page login-page" },
            React.createElement("header", { className: "site-nav" },
                React.createElement(Logo, null)),
            React.createElement("main", { className: "login-shell" },
                React.createElement(Card, { className: "study-panel" },
                    React.createElement("span", { className: "detail-icon" },
                        React.createElement(LockKeyhole, { size: 23 })),
                    React.createElement("h1", null, "Researcher login"),
                    React.createElement("p", null, "Sign in to manage the study and view experimental data."),
                    loggedIn === undefined && loading && React.createElement(Alert, null, "Checking session\u2026"),
                    React.createElement("form", { className: "stack", onSubmit: authorize },
                        React.createElement("label", null,
                            "Password",
                            React.createElement("input", { value: password, onChange: e => setPassword(e.target.value), type: "password", className: "input", autoComplete: "current-password", required: true })),
                        error && React.createElement(Alert, { error: true }, error),
                        React.createElement(Button, { type: "submit", disabled: busy }, busy ? "Signing in…" : "Sign in")))));
    return React.createElement("div", { className: `dashboard ${dark ? "dark" : ""}` },
        mobile && React.createElement("button", { className: "nav-scrim", onClick: () => setMobile(false), "aria-label": "Close navigation" }),
        React.createElement("aside", { className: `dashboard-sidebar ${mobile ? "open" : ""}` },
            React.createElement("div", { className: "sidebar-head" },
                React.createElement(Logo, null),
                React.createElement(Button, { className: "sidebar-close icon-button", variant: "ghost", onClick: () => setMobile(false), "aria-label": "Close navigation" },
                    React.createElement(X, { size: 18 }))),
            React.createElement("span", { className: "sidebar-label" }, "RESEARCH STUDIO"),
            React.createElement("nav", { "aria-label": "Research sections" }, menu.map(([title, Icon]) => React.createElement("button", { key: title, className: page === title ? "selected" : "", onClick: () => move(title), "aria-current": page === title ? "page" : undefined },
                React.createElement(Icon, { size: 18 }),
                React.createElement("span", null, title)))),
            React.createElement("div", { className: "sidebar-foot" },
                React.createElement(FlaskConical, { size: 18 }),
                React.createElement("div", null,
                    React.createElement("b", null, "Advertising study"),
                    React.createElement("small", null, "PoME \u00D7 CS\u2013CD")))),
        React.createElement("div", { className: "dashboard-main" },
            React.createElement("header", { className: "dashboard-header" },
                React.createElement("div", null,
                    React.createElement(Button, { className: "mobile-nav icon-button", variant: "ghost", "aria-label": "Open navigation", onClick: () => setMobile(!mobile) },
                        React.createElement(Menu, { size: 22 })),
                    React.createElement("span", null, "Research workspace")),
                React.createElement("div", { className: "dashboard-header-actions" },
                    React.createElement("select", { className: "input dataset-picker", "aria-label": "Dataset", value: mode, onChange: e => { setFilters(filtersInitial); setMode(e.target.value); } }, Object.entries(datasetLabels).map(([key, value]) => React.createElement("option", { key: key, value: key }, value))),
                    React.createElement(Button, { className: "icon-button", variant: "ghost", onClick: theme, "aria-label": dark ? "Use light mode" : "Use dark mode" }, dark ? React.createElement(Sun, { size: 19 }) : React.createElement(Moon, { size: 19 })),
                    React.createElement(Button, { className: "icon-button", variant: "ghost", onClick: () => void logout().catch(err => setError(errorText(err))), "aria-label": "Log out" },
                        React.createElement(LogOut, { size: 19 })))),
            React.createElement("main", { className: "dashboard-content" },
                React.createElement("div", { className: "dashboard-heading" },
                    React.createElement("div", null,
                        React.createElement("h1", null, page),
                        React.createElement("p", null, descriptions[page])),
                    React.createElement(Button, { variant: "outline", onClick: () => refresh(v => v + 1) },
                        React.createElement(RotateCcw, { size: 15 }),
                        " Refresh")),
                mode !== "research" && React.createElement("div", { className: "dataset-notice" }, mode === "synthetic"
                    ? "Synthetic demonstration. Simulated records and model evaluations are for demonstration only."
                    : "Recorded demo sessions. These responses are excluded from the research dataset."),
                hasFilters && React.createElement(Card, { className: "filters" },
                    React.createElement("label", null,
                        "Condition",
                        React.createElement("select", { className: "input", value: filters.condition, onChange: e => setFilters({ ...filters, condition: e.target.value }) },
                            React.createElement("option", { value: "" }, "All conditions"),
                            conditions.map(c => React.createElement("option", { key: c, value: c },
                                c,
                                " \u00B7 ",
                                conditionLabels[c])))),
                    React.createElement("label", null,
                        "Product",
                        React.createElement("select", { className: "input", value: filters.category, onChange: e => setFilters({ ...filters, category: e.target.value }) },
                            React.createElement("option", { value: "" }, "All products"),
                            protocol?.categories.map(c => React.createElement("option", { key: c }, c)))),
                    React.createElement("label", null,
                        "Ad order",
                        React.createElement("select", { className: "input", value: filters.position, onChange: e => setFilters({ ...filters, position: e.target.value }) },
                            React.createElement("option", { value: "" }, "Both ads"),
                            React.createElement("option", { value: "1" }, "First ad"),
                            React.createElement("option", { value: "2" }, "Second ad"))),
                    React.createElement("label", null,
                        "From",
                        React.createElement("input", { className: "input", type: "date", value: filters.date_from, onChange: e => setFilters({ ...filters, date_from: e.target.value }) })),
                    React.createElement("label", null,
                        "To",
                        React.createElement("input", { className: "input", type: "date", value: filters.date_to, onChange: e => setFilters({ ...filters, date_to: e.target.value }) })),
                    React.createElement(Button, { variant: "ghost", onClick: () => setFilters(filtersInitial) }, "Reset")),
                error && React.createElement(Alert, { error: true }, error),
                loading && React.createElement(Alert, null, "Loading workspace\u2026"),
                data && React.createElement(Workspace, { key: mode + page, data: data, mode: mode, page: page, protocol: protocol }))));
}
const descriptions = {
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
const exportLink = (kind, mode) => `/api/research/export/${kind}?mode=${mode}`;
function Workspace({ page, data, mode, protocol }) {
    const label = datasetLabels[mode];
    const group = data.by_condition;
    if (page === "Overview") {
        const totals = data.totals;
        const summary = data.filtered;
        return React.createElement(React.Fragment, null,
            mode === "research" && !totals.participants && React.createElement(Alert, null, "No research participants yet. Select Synthetic demonstration to explore a populated workspace."),
            React.createElement("div", { className: "metric-grid" },
                React.createElement(Metric, { icon: Users, caption: "Participants", value: format(totals.participants, 0), detail: "All enrolled sessions" }),
                React.createElement(Metric, { icon: ClipboardList, caption: "Completed studies", value: format(totals.completed, 0), detail: `${percent(totals.completion_rate)} completion rate` }),
                React.createElement(Metric, { icon: Eye, caption: "Rated exposures", value: format(totals.exposures, 0), detail: "Completed sessions" }),
                React.createElement(Metric, { icon: Target, caption: "Mean trust", value: format(summary.trust), detail: "Out of 5 \u00B7 filtered" })),
            React.createElement("div", { className: "chart-grid" },
                React.createElement(Bars, { title: "Outcomes by condition", detail: label, rows: group, x: "condition", series: outcomes.map(key => ({ key, label: labels[key] })), domain: [0, 5] }),
                React.createElement(Bars, { title: "Disclosure recognition and menu use", detail: label + " · C recognition is a false report", rows: group, x: "condition", series: [{ key: "recognized", label: "Reported recognition" }, { key: "menu_rate", label: "Menu opened" }], domain: [0, 1], rate: true })),
            React.createElement("div", { className: "metric-grid" },
                React.createElement(Metric, { icon: Eye, caption: "Mean authenticity", value: format(summary.authenticity), detail: "Out of 5 \u00B7 filtered" }),
                React.createElement(Metric, { icon: ShoppingBag, caption: "Mean purchase intention", value: format(summary.purchase), detail: "Out of 5 \u00B7 filtered" }),
                React.createElement(Metric, { icon: Activity, caption: "Mean active viewing", value: summary.active_ms == null ? "—" : format(summary.active_ms / 1000, 1) + " s", detail: "Active tab and ad in view" }),
                React.createElement(Metric, { icon: Target, caption: "Reported recognition", value: percent(summary.recognized), detail: `Menu opening rate ${percent(summary.menu_rate)}` })));
    }
    if (page === "Participants")
        return React.createElement(People, { participants: data.participants });
    if (page === "Advertisement experiments")
        return React.createElement(React.Fragment, null,
            React.createElement(Bars, { title: "Assigned disclosure sequences", detail: label + " · includes incomplete sessions", rows: data.balance.pairs, x: "pair", series: [{ key: "assignments", label: "Assignments" }] }),
            React.createElement(Card, { className: "table-card" },
                React.createElement("h2", null, "Product allocation by order and disclosure"),
                React.createElement(DataTable, { columns: ["Product", "Order", "Condition", "Assignments"], rows: data.balance.cells.map(r => [humanize(r.ad_id), r.position, r.condition, r.assignments]) })));
    if (page === "Behavioural analytics") {
        const bins = [[0, 10], [10, 20], [20, 30], [30, 45], [45, 60], [60, Infinity]];
        const times = data.rows.flatMap(row => row.active_view_ms === null ? [] : [row.active_view_ms / 1000]);
        const distribution = times.length ? bins.map(([a, b]) => ({ time: b === Infinity ? "60+ s" : a + "–" + b + " s", count: times.filter(n => n >= a && n < b).length })) : [];
        return React.createElement("div", { className: "chart-grid" },
            React.createElement(Bars, { title: "Active viewing distribution", detail: label, rows: distribution, x: "time", series: [{ key: "count", label: "Exposures" }] }),
            React.createElement(Bars, { title: "Menu opening by disclosure condition", detail: label, rows: group, x: "condition", series: [{ key: "menu_rate", label: "Menu opened" }], domain: [0, 1], rate: true }),
            React.createElement(ScatterPlot, { title: "Viewing time and trust", detail: label, rows: data.rows.map(r => ({ ...r, seconds: r.active_view_ms == null ? null : r.active_view_ms / 1000 })), x: "seconds", y: "trust", labelX: "Active viewing (s)", labelY: "Trust" }),
            React.createElement(ScatterPlot, { title: "Menu openings and trust", detail: label, rows: data.rows, x: "menu_click_count", y: "trust", labelX: "Menu openings", labelY: "Trust" }));
    }
    if (page === "Consumer trust analysis") {
        const categories = (protocol?.categories || []).map(category => ({
            category: category.replace("Wireless ", ""), ...means(data.rows.filter(r => r.category === category)),
        }));
        const order = [1, 2].map(position => ({ order: position === 1 ? "First ad" : "Second ad",
            ...means(data.rows.filter(row => row.position === position)) }));
        return React.createElement("div", { className: "chart-grid" },
            React.createElement(Bars, { title: "Trust and authenticity by condition", detail: label, rows: group, x: "condition", series: [{ key: "trust", label: "Trust" }, { key: "authenticity", label: "Authenticity" }], domain: [0, 5] }),
            React.createElement(ScatterPlot, { title: "AI familiarity and trust", detail: label, rows: data.rows, x: "ai_familiarity", y: "trust", labelX: "AI familiarity", labelY: "Trust", outcome: true }),
            React.createElement(Bars, { title: "Trust by product category", detail: label, rows: categories, x: "category", series: [{ key: "trust", label: "Trust" }], domain: [0, 5] }),
            React.createElement(Bars, { title: "First versus second exposure", detail: label, rows: order, x: "order", series: outcomes.map(key => ({ key, label: labels[key] })), domain: [0, 5] }));
    }
    if (page === "Purchase intention analysis")
        return React.createElement("div", { className: "chart-grid" },
            React.createElement(Bars, { title: "Purchase intention by condition", detail: label, rows: group, x: "condition", series: [{ key: "purchase", label: "Purchase intention" }], domain: [0, 5] }),
            React.createElement(Bars, { title: "Simulated purchase interaction", detail: label, rows: group, x: "condition", series: [{ key: "buy_rate", label: "Simulated purchase click" }], domain: [0, 1], rate: true }));
    if (page === "Statistical analysis")
        return React.createElement(StatisticalLab, { mode: mode });
    if (page === "Machine learning lab")
        return React.createElement(LearningLab, { mode: mode, categories: protocol?.categories || [], rows: data.rows, minimum: data.minimum, participants: data.totals.completed });
    if (page === "Business insights")
        return React.createElement(Business, { byCondition: group });
    if (page === "Dataset management")
        return React.createElement(ExportCards, { mode: mode, items: [
                ["complete", "Complete anonymized dataset", "One row per completed exposure with ratings and behavioural measures.", "CSV"],
                ["behaviour", "Behavioural data", "Recorded interaction events. Synthetic mode exports behavioural summaries.", "CSV"],
                ["questionnaire", "Questionnaire responses", "Individual responses, response timing and calculated scores.", "CSV"],
                ["assignments", "Assignment summary", "Allocation counts by condition, advertisement and presentation order.", "CSV"],
                ["dictionary", "Data dictionary", "Variable definitions, study protocol, disclosure wording and catalogue.", "JSON"],
                ["synthetic", "Synthetic sample dataset", "A reproducible demonstration dataset with 120 synthetic participants.", "CSV"],
            ] });
    if (page === "Reports")
        return React.createElement(ExportCards, { mode: mode, items: [
                ["report", "Study summary", "Measured outcomes, available comparisons and analysis settings.", "PDF"],
                ["statistics", "Statistical analysis", "Descriptive summaries, reliability and available model contrasts.", "JSON"],
                ["models", "Machine learning evaluation", "Saved model versions, feature sets and holdout metrics.", "JSON"],
            ] });
    return React.createElement(Card, { className: "table-card" },
        React.createElement("h2", null, "Study protocol"),
        React.createElement(DataTable, { columns: ["Setting", "Value"], rows: [
                ["Protocol version", protocol?.protocol || "—"], ["Research eligibility", protocol ? `India residents, adults aged ${protocol.age.join("–")}` : "—"],
                ["Allocation", "Two products with two disclosure conditions in randomized blocks"],
                ["Rating scale", "1 (strongly disagree) to 5 (strongly agree)"], ["AI awareness", "Collected after both ads are rated"],
            ] }),
        React.createElement("h2", { className: "mt-6" }, "Advertisement assets"),
        React.createElement("div", { className: "catalogue" }, ["headphones", "watch", "bottle", "sneakers", "backpack", "speaker"].map((id, i) => React.createElement("div", { key: id },
            React.createElement("img", { src: `/study-assets/products/${id}.jpg`, alt: "" }),
            React.createElement("strong", null, protocol?.categories[i] || humanize(id))))));
}
const means = (rows) => Object.fromEntries(outcomes.map(key => [key, rows.length ? rows.reduce((sum, row) => sum + row[key], 0) / rows.length : null]));
function Metric({ icon: Icon, caption, value, detail }) {
    return React.createElement(Card, { className: "metric" },
        React.createElement("div", null,
            React.createElement("span", null, caption),
            React.createElement("span", { className: "metric-icon" },
                React.createElement(Icon, { size: 18 }))),
        React.createElement("strong", null, value),
        React.createElement("small", null, detail));
}
function People({ participants }) {
    const [page, setPage] = useState(0);
    const max = Math.max(0, Math.ceil(participants.length / 20) - 1);
    return React.createElement(Card, { className: "table-card" },
        React.createElement(DataTable, { columns: ["Participant ID", "Status", "Enrolled"], rows: participants.slice(page * 20, page * 20 + 20).map(p => [React.createElement("code", null, p.id), React.createElement("span", { className: `tag ${p.status === "complete" ? "tag-complete" : ""}` }, humanize(p.status)), new Date(p.created).toLocaleString("en-IN")]) }),
        participants.length > 20 && React.createElement("div", { className: "inline-actions pagination" },
            React.createElement(Button, { variant: "outline", disabled: !page, onClick: () => setPage(p => p - 1) }, "Previous"),
            React.createElement("span", null,
                "Page ",
                page + 1,
                " of ",
                max + 1),
            React.createElement(Button, { variant: "outline", disabled: page >= max, onClick: () => setPage(p => p + 1) }, "Next")));
}
function ExportCards({ mode, items }) {
    return React.createElement("div", { className: "export-grid" }, items.map(([kind, title, detail, type]) => React.createElement(Card, { className: "export-card", key: kind },
        React.createElement("span", { className: "detail-icon" },
            React.createElement(Download, { size: 20 })),
        React.createElement("h2", null, title),
        React.createElement("p", null, detail),
        React.createElement("a", { className: "button button-outline", href: exportLink(kind, mode) },
            "Download ",
            type))));
}
function Business({ byCondition }) {
    const c = byCondition.find(row => row.condition === "C");
    const delta = (value, base, rate = false) => value == null || base == null ? "—" :
        (value - base > 0 ? "+" : "") + format((value - base) * (rate ? 100 : 1)) + (rate ? " pp" : "");
    return React.createElement(React.Fragment, null,
        React.createElement(Card, { className: "table-card" },
            React.createElement("h2", null, "Measured differences against no disclosure"),
            React.createElement(DataTable, { columns: ["Condition", "Exposures", "Trust", "Authenticity", "Purchase intention", "Simulated purchase rate"], rows: byCondition.map(row => [row.condition + " · " + conditionLabels[row.condition], row.n, delta(row.trust, c?.trust),
                    delta(row.authenticity, c?.authenticity), delta(row.purchase, c?.purchase), delta(row.buy_rate, c?.buy_rate, true)]) }),
            React.createElement("p", { className: "muted" }, "These are descriptive differences. Use Statistical analysis to assess the evidence for differences in ratings.")),
        React.createElement(Card, { className: "table-card" },
            React.createElement("h2", null, "Potential business impact"),
            React.createElement("ol", { className: "impact-steps" }, ["AI disclosure", "Consumer awareness", "Trust and authenticity", "Purchase intention", "Potential sales impact", "Potential profitability impact"].map(x => React.createElement("li", { key: x }, x))),
            React.createElement("p", { className: "muted" }, "The study measures ratings and simulated purchase actions. Estimating actual sales or profitability would require transaction and cost data.")));
}
