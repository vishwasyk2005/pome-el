import React, { useRef, useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card, Empty } from "./ui.js";
export const palette = ["#6559e5", "#27a5ac", "#ef9469", "#498ce8"];
function Chart({ title, detail, children }) {
    const node = useRef(null);
    const [error, setError] = useState("");
    async function png() {
        const svg = node.current?.querySelector("svg.recharts-surface");
        if (!svg)
            return;
        setError("");
        const image = new Image();
        const uri = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
        try {
            image.src = uri;
            await image.decode();
            const canvas = document.createElement("canvas");
            const width = Math.max(380, image.width), height = image.height;
            const legend = Array.from(node.current?.querySelectorAll(".recharts-legend-item") || []);
            const fullHeight = height + 56 + (legend.length ? legend.length * 20 + 8 : 0);
            canvas.width = width * 2;
            canvas.height = fullHeight * 2;
            const context = canvas.getContext("2d");
            if (!context)
                throw new Error("Canvas unavailable");
            context.scale(2, 2);
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, width, fullHeight);
            context.fillStyle = "#182345";
            context.font = "bold 16px system-ui";
            context.fillText(title, 10, 25);
            context.fillStyle = "#4b5477";
            context.font = "12px system-ui";
            if (detail)
                context.fillText(detail, 10, 44);
            context.drawImage(image, 0, 56);
            legend.forEach((item, i) => {
                const y = height + 66 + i * 20;
                context.fillStyle = item.querySelector("path[fill]")?.getAttribute("fill") || palette[i % palette.length];
                context.fillRect(13, y, 11, 11);
                context.fillStyle = "#182345";
                context.fillText(item.textContent || "", 30, y + 10);
            });
            const anchor = document.createElement("a");
            anchor.href = canvas.toDataURL("image/png");
            anchor.download = title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png";
            anchor.click();
        }
        catch {
            setError("Could not export this chart as PNG.");
        }
        finally {
            URL.revokeObjectURL(uri);
        }
    }
    return React.createElement(Card, { className: "chart-card" },
        React.createElement("div", { className: "card-head" },
            React.createElement("div", null,
                React.createElement("h2", null, title),
                detail && React.createElement("p", null, detail)),
            children && React.createElement(Button, { onClick: png, variant: "ghost", className: "icon-button", title: "Download chart as PNG", "aria-label": `Download ${title} as PNG` },
                React.createElement(Download, { size: 17 }))),
        error && React.createElement("p", { role: "alert", className: "chart-error" }, error),
        React.createElement("div", { ref: node, className: "chart-graphic" }, children || React.createElement(Empty, null, "No matching observations.")));
}
const axis = { fill: "#737b98", fontSize: 12 };
const grid = "#a2accf45";
const tooltip = { background: "#fff", border: "1px solid #dedff0", borderRadius: 10, color: "#172141" };
export function Bars({ title, detail, rows, x, series, domain, rate = false }) {
    const populated = rows.some(row => series.some(s => typeof row[s.key] === "number"));
    const format = (n) => rate ? Math.round(n * 100) + "%" : String(n);
    return React.createElement(Chart, { title: title, detail: detail }, populated && React.createElement(ResponsiveContainer, { width: "100%", height: 270 },
        React.createElement(BarChart, { data: rows, margin: { top: 12, left: -14, right: 12, bottom: 10 } },
            React.createElement(CartesianGrid, { vertical: false, stroke: grid, strokeDasharray: "3 5" }),
            React.createElement(XAxis, { dataKey: x, tick: axis, axisLine: false, tickLine: false, tickMargin: 10 }),
            React.createElement(YAxis, { tick: axis, axisLine: false, tickLine: false, domain: domain, tickFormatter: format }),
            React.createElement(Tooltip, { contentStyle: tooltip, cursor: { fill: "#6659e515" }, formatter: (value) => format(Math.round(value * 100) / 100) }),
            series.length > 1 && React.createElement(Legend, { iconType: "circle" }),
            series.map((item, i) => React.createElement(Bar, { key: item.key, name: item.label, dataKey: item.key, fill: palette[i], radius: [5, 5, 0, 0], maxBarSize: 42, isAnimationActive: false }, series.length === 1 && rows.length <= 6 && rows.map((_, j) => React.createElement(Cell, { key: j, fill: palette[j % palette.length] })))))));
}
export function ScatterPlot({ title, detail, rows, x, y, labelX, labelY, outcome = false, residual = false, reference = false }) {
    const valid = rows.filter(row => typeof row[x] === "number" && typeof row[y] === "number");
    return React.createElement(Chart, { title: title, detail: detail }, valid.length > 0 && React.createElement(ResponsiveContainer, { width: "100%", height: 275 },
        React.createElement(ScatterChart, { margin: { top: 12, left: 5, right: 22, bottom: 18 } },
            React.createElement(CartesianGrid, { stroke: grid, strokeDasharray: "3 5" }),
            React.createElement(XAxis, { type: "number", dataKey: x, name: labelX, tick: axis, axisLine: false, tickLine: false, domain: outcome ? [1, 5] : undefined, label: { value: labelX, position: "bottom", fill: axis.fill } }),
            React.createElement(YAxis, { type: "number", dataKey: y, name: labelY, tick: axis, axisLine: false, tickLine: false, domain: outcome && !residual ? [1, 5] : undefined, label: { value: labelY, angle: -90, position: "insideLeft", fill: axis.fill } }),
            React.createElement(Tooltip, { cursor: { strokeDasharray: "3 5" }, contentStyle: tooltip }),
            residual && React.createElement(ReferenceLine, { y: 0, stroke: axis.fill, strokeDasharray: "5 4" }),
            reference && React.createElement(ReferenceLine, { segment: [{ x: 1, y: 1 }, { x: 5, y: 5 }], stroke: axis.fill, strokeDasharray: "5 4" }),
            React.createElement(Scatter, { data: valid, fill: palette[0], fillOpacity: .53, isAnimationActive: false }))));
}
