export type Mode = "research" | "demo" | "synthetic";
export type Variant = "behavioural" | "enhanced";
export type Condition = "A" | "B" | "C";
export type Ad = {
  id: string; brand: string; name: string; category: string; price: number; tone: string;
  description: string; image: string; exposure_id: string; position: 1 | 2; condition?: Condition;
};
export type Study = { mode: Mode } & (
  { stage: "ad"; ad: Ad } | { stage: "awareness"; ads: Ad[] } | { stage: "complete" }
);
export type Protocol = {
  protocol: string; age: [number, number]; items: Record<string, [string, string][]>;
  context: Record<string, string>; categories: string[];
};
export type Outcome = "trust" | "authenticity" | "purchase";
export const outcomes: Outcome[] = ["trust", "authenticity", "purchase"];
export const labels: Record<Outcome, string> = {
  trust: "Consumer trust", authenticity: "Perceived authenticity", purchase: "Purchase intention",
};
export const conditionLabels: Record<Condition, string> = { A: "Visible label", B: "Menu disclosure", C: "No disclosure" };
export const datasetLabels: Record<Mode, string> = {
  research: "Research data", demo: "Recorded demos", synthetic: "Synthetic demonstration",
};

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, options: RequestInit = {}, key?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (key) headers.set("X-Study-Key", key);
  const reply = await fetch("/api" + path, { ...options, headers });
  if (!reply.ok) {
    const body = await reply.json().catch(() => ({}));
    throw new RequestError(reply.status, body.detail || "The request could not be completed.");
  }
  return reply.json() as Promise<T>;
}

export const post = (value: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(value) });
export const errorText = (error: unknown) => error instanceof Error ? error.message : "The request failed.";
export const storage = {
  read<T>(key: string, fallback: T): T {
    try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; }
    catch { return fallback; }
  },
  write(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private storage may be unavailable. */ }
  },
  remove(key: string) { try { localStorage.removeItem(key); } catch { /* No stored item. */ } },
};

export const format = (number: number | null | undefined, places = 2) =>
  number == null ? "—" : number.toLocaleString("en-IN", { maximumFractionDigits: places, minimumFractionDigits: places });
export const percent = (number: number | null | undefined) => number == null ? "—" : format(number * 100, 0) + "%";
export const humanize = (value: string) => value.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());
