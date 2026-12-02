import { copyFile, mkdir, writeFile } from "node:fs/promises";

const vendors = [
  ["react/umd/react.production.min.js", "react", "React", "useState useEffect useRef useMemo useCallback useId forwardRef", true],
  ["react-dom/umd/react-dom.production.min.js", "react-dom", "ReactDOM", "createRoot"],
  ["react-is/umd/react-is.production.min.js", "react-is", "ReactIs", ""],
  ["prop-types/prop-types.min.js", "prop-types", "PropTypes", ""],
  ["framer-motion/dist/framer-motion.js", "framer", "Motion", "motion AnimatePresence MotionConfig"],
  ["lucide-react/dist/umd/lucide-react.min.js", "lucide", "LucideReact", "Activity ArrowRight BarChart3 BookOpen Brain CircuitBoard ClipboardList Database Download ExternalLink Eye FlaskConical ImagePlus Info LayoutDashboard LockKeyhole LogOut Menu MoreHorizontal Moon PanelsTopLeft Play RotateCcw ScanLine Settings ShieldCheck ShoppingBag Sparkles Sun Target Timer Users X"],
  ["recharts/umd/Recharts.js", "recharts", "Recharts", "ResponsiveContainer BarChart Bar CartesianGrid XAxis YAxis Tooltip Legend ScatterChart Scatter Cell ReferenceLine"],
];

await mkdir("dist/vendor", { recursive: true });
await mkdir("dist/vendor/licenses", { recursive: true });
await copyFile("index.html", "dist/index.html");
await writeFile("dist/vendor/react-alias.js", "window.react = window.React;\n");
for (const [source, file, namespace, names, hasDefault] of vendors) {
  await copyFile("node_modules/" + source, "dist/vendor/" + file + ".js");
  const exports = names ? "export const { " + names.split(" ").join(", ") + " } = source;\n" : "";
  await writeFile("dist/vendor/" + file + ".mjs",
    "const source = window." + namespace + ";\n" + exports + (hasDefault ? "export default source;\n" : ""));
  const pkg = source.split("/")[0];
  await copyFile("node_modules/" + pkg + "/LICENSE" + (pkg === "framer-motion" ? ".md" : ""),
    "dist/vendor/licenses/" + pkg + ".txt");
}
await copyFile("node_modules/recharts/umd/Recharts.js.LICENSE.txt", "dist/vendor/licenses/recharts-bundle.txt");
