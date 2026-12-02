export const outcomes = ["trust", "authenticity", "purchase"];
export const labels = {
    trust: "Consumer trust", authenticity: "Perceived authenticity", purchase: "Purchase intention",
};
export const conditionLabels = { A: "Visible label", B: "Menu disclosure", C: "No disclosure" };
export const datasetLabels = {
    research: "Research data", demo: "Recorded demos", synthetic: "Synthetic demonstration",
};
export class RequestError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export async function api(path, options = {}, key) {
    const headers = new Headers(options.headers);
    if (options.body)
        headers.set("Content-Type", "application/json");
    if (key)
        headers.set("X-Study-Key", key);
    const reply = await fetch("/api" + path, { ...options, headers });
    if (!reply.ok) {
        const body = await reply.json().catch(() => ({}));
        throw new RequestError(reply.status, body.detail || "The request could not be completed.");
    }
    return reply.json();
}
export const post = (value) => ({ method: "POST", body: JSON.stringify(value) });
export const errorText = (error) => error instanceof Error ? error.message : "The request failed.";
export const storage = {
    read(key, fallback) {
        try {
            const value = localStorage.getItem(key);
            return value ? JSON.parse(value) : fallback;
        }
        catch {
            return fallback;
        }
    },
    write(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        }
        catch { /* Private storage may be unavailable. */ }
    },
    remove(key) { try {
        localStorage.removeItem(key);
    }
    catch { /* No stored item. */ } },
};
export const format = (number, places = 2) => number == null ? "—" : number.toLocaleString("en-IN", { maximumFractionDigits: places, minimumFractionDigits: places });
export const percent = (number) => number == null ? "—" : format(number * 100, 0) + "%";
export const humanize = (value) => value.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());
