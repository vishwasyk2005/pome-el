import React, { useRef, useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card, Empty } from "./ui.js";

export const palette = ["#6559e5", "#27a5ac", "#ef9469", "#498ce8"];
type Datum = Record<string, string | number | boolean | null | undefined>;
type Series = { key: string; label: string };

function Chart({ title, detail, children }: { title: string; detail?: string; children: React.ReactNode }) {
  const node = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  async function png() {
    const svg = node.current?.querySelector("svg.recharts-surface");
    if (!svg) return;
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
      canvas.width = width * 2; canvas.height = fullHeight * 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.scale(2, 2); context.fillStyle = "#ffffff"; context.fillRect(0, 0, width, fullHeight);
      context.fillStyle = "#182345"; context.font = "bold 16px system-ui"; context.fillText(title, 10, 25);
      context.fillStyle = "#4b5477"; context.font = "12px system-ui";
      if (detail) context.fillText(detail, 10, 44);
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
    } catch { setError("Could not export this chart as PNG."); }
    finally { URL.revokeObjectURL(uri); }
  }
  return <Card className="chart-card">
    <div className="card-head"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>
      {children && <Button onClick={png} variant="ghost" className="icon-button" title="Download chart as PNG" aria-label={`Download ${title} as PNG`}><Download size={17} /></Button>}
    </div>
    {error && <p role="alert" className="chart-error">{error}</p>}
    <div ref={node} className="chart-graphic">{children || <Empty>No matching observations.</Empty>}</div>
  </Card>;
}

const axis = { fill: "#737b98", fontSize: 12 };
const grid = "#a2accf45";
const tooltip = { background: "#fff", border: "1px solid #dedff0", borderRadius: 10, color: "#172141" };

export function Bars({ title, detail, rows, x, series, domain, rate = false }: {
  title: string; detail?: string; rows: Datum[]; x: string; series: Series[];
  domain?: [number, number]; rate?: boolean;
}) {
  const populated = rows.some(row => series.some(s => typeof row[s.key] === "number"));
  const format = (n: number) => rate ? Math.round(n * 100) + "%" : String(n);
  return <Chart title={title} detail={detail}>
    {populated && <ResponsiveContainer width="100%" height={270}>
      <BarChart data={rows} margin={{ top: 12, left: -14, right: 12, bottom: 10 }}>
        <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 5" />
        <XAxis dataKey={x} tick={axis} axisLine={false} tickLine={false} tickMargin={10} />
        <YAxis tick={axis} axisLine={false} tickLine={false} domain={domain} tickFormatter={format} />
        <Tooltip contentStyle={tooltip} cursor={{ fill: "#6659e515" }} formatter={(value: number) => format(Math.round(value * 100) / 100)} />
        {series.length > 1 && <Legend iconType="circle" />}
        {series.map((item, i) => <Bar key={item.key} name={item.label} dataKey={item.key} fill={palette[i]} radius={[5, 5, 0, 0]} maxBarSize={42} isAnimationActive={false}>
          {series.length === 1 && rows.length <= 6 && rows.map((_, j) => <Cell key={j} fill={palette[j % palette.length]} />)}
        </Bar>)}
      </BarChart>
    </ResponsiveContainer>}
  </Chart>;
}

export function ScatterPlot({ title, detail, rows, x, y, labelX, labelY, outcome = false, residual = false, reference = false }: {
  title: string; detail?: string; rows: Datum[]; x: string; y: string;
  labelX: string; labelY: string; outcome?: boolean; residual?: boolean; reference?: boolean;
}) {
  const valid = rows.filter(row => typeof row[x] === "number" && typeof row[y] === "number");
  return <Chart title={title} detail={detail}>
    {valid.length > 0 && <ResponsiveContainer width="100%" height={275}>
      <ScatterChart margin={{ top: 12, left: 5, right: 22, bottom: 18 }}>
        <CartesianGrid stroke={grid} strokeDasharray="3 5" />
        <XAxis type="number" dataKey={x} name={labelX} tick={axis} axisLine={false} tickLine={false}
          domain={outcome ? [1, 5] : undefined} label={{ value: labelX, position: "bottom", fill: axis.fill }} />
        <YAxis type="number" dataKey={y} name={labelY} tick={axis} axisLine={false} tickLine={false}
          domain={outcome && !residual ? [1, 5] : undefined}
          label={{ value: labelY, angle: -90, position: "insideLeft", fill: axis.fill }} />
        <Tooltip cursor={{ strokeDasharray: "3 5" }} contentStyle={tooltip} />
        {residual && <ReferenceLine y={0} stroke={axis.fill} strokeDasharray="5 4" />}
        {reference && <ReferenceLine segment={[{ x: 1, y: 1 }, { x: 5, y: 5 }]} stroke={axis.fill} strokeDasharray="5 4" />}
        <Scatter data={valid} fill={palette[0]} fillOpacity={.53} isAnimationActive={false} />
      </ScatterChart>
    </ResponsiveContainer>}
  </Chart>;
}
