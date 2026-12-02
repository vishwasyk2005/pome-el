import { storage } from "./api.js";
const maxMs = 86_400_000;
const duration = (ms) => Math.round(Math.min(maxMs, Math.max(0, ms)));
export class AdClock {
    snapshot;
    previous = performance.now();
    cardVisible = false;
    labelVisible = false;
    covered = false;
    observer;
    labelObserver;
    registeredLabel = null;
    lastScroll = 0;
    timer = null;
    supportsVisibility = typeof IntersectionObserver !== "undefined";
    key;
    constructor(id) {
        this.key = "adlab-ad-" + id;
        this.snapshot = storage.read(this.key, {
            started: Date.now(), active: 0, disclosure: 0, events: [], ended: false,
        });
    }
    get hasEnded() { return this.snapshot.ended; }
    get events() { return [...this.snapshot.events]; }
    get visible() { return this.cardVisible && !this.covered && document.visibilityState === "visible"; }
    accrue = () => {
        const current = performance.now();
        if (this.visible && !this.snapshot.ended) {
            this.snapshot.active += current - this.previous;
            if (this.labelVisible)
                this.snapshot.disclosure += current - this.previous;
        }
        this.previous = current;
    };
    visibility = () => {
        // visibilitychange fires after state changes, so accrue using the previous state.
        const current = performance.now();
        if (document.visibilityState === "hidden" && this.cardVisible && !this.covered && !this.snapshot.ended) {
            this.snapshot.active += current - this.previous;
            if (this.labelVisible)
                this.snapshot.disclosure += current - this.previous;
        }
        this.previous = current;
        this.persist();
    };
    persist = () => storage.write(this.key, this.snapshot);
    pagehide = () => { this.accrue(); this.persist(); };
    scroll = () => {
        const now = performance.now();
        if (!this.visible || now - this.lastScroll < 250)
            return;
        this.lastScroll = now;
        const height = document.documentElement.scrollHeight - window.innerHeight;
        this.record("scroll", { depth: height > 0 ? Math.max(0, Math.min(1, window.scrollY / height)) : 0 });
    };
    start(card) {
        if (!this.snapshot.events.length)
            this.record("ad_start");
        if (this.supportsVisibility) {
            this.observer = new IntersectionObserver(([entry]) => {
                this.accrue();
                this.cardVisible = entry.isIntersecting && entry.intersectionRatio >= .25;
            }, { threshold: [0, .25] });
            this.observer.observe(card);
        }
        this.observeLabel(this.registeredLabel);
        document.addEventListener("visibilitychange", this.visibility);
        window.addEventListener("pagehide", this.pagehide);
        window.addEventListener("scroll", this.scroll, { passive: true });
        this.timer = setInterval(this.pagehide, 700);
    }
    observeLabel = (element) => {
        this.registeredLabel = element;
        this.labelObserver?.disconnect();
        this.accrue();
        this.labelVisible = false;
        if (!element || !this.supportsVisibility || this.snapshot.ended)
            return;
        this.labelObserver = new IntersectionObserver(([entry]) => {
            this.accrue();
            this.labelVisible = entry.isIntersecting && entry.intersectionRatio >= .5;
        }, { threshold: [0, .5] });
        this.labelObserver.observe(element);
    };
    cover(value) {
        this.accrue();
        this.covered = value;
    }
    record(kind, extra = {}) {
        if (this.snapshot.ended || this.snapshot.events.length >= 1199)
            return;
        this.snapshot.events.push({ id: crypto.randomUUID(), kind, at_ms: duration(Date.now() - this.snapshot.started), ...extra });
        this.persist();
    }
    end() {
        if (this.snapshot.ended)
            return;
        this.accrue();
        const at = duration(Date.now() - this.snapshot.started);
        const active = Math.min(at, duration(this.snapshot.active));
        this.snapshot.events.push({
            id: crypto.randomUUID(), kind: "ad_view", at_ms: at,
            active_ms: this.supportsVisibility ? active : null,
            disclosure_ms: this.supportsVisibility ? Math.min(active, duration(this.snapshot.disclosure)) : null,
        });
        this.snapshot.ended = true;
        this.persist();
    }
    stop() {
        this.pagehide();
        this.observer?.disconnect();
        this.labelObserver?.disconnect();
        document.removeEventListener("visibilitychange", this.visibility);
        window.removeEventListener("pagehide", this.pagehide);
        window.removeEventListener("scroll", this.scroll);
        if (this.timer != null)
            clearInterval(this.timer);
    }
    clear() {
        this.stop();
        storage.remove(this.key);
    }
}
export class QuestionClock {
    snapshot;
    last = performance.now();
    visible = document.visibilityState === "visible";
    onscreen = new Set();
    observer;
    timer;
    key;
    supported = typeof IntersectionObserver !== "undefined";
    cleared = false;
    constructor(id) {
        this.key = "adlab-questions-" + id;
        this.snapshot = storage.read(this.key, { total: 0, ticks: {}, answered: {} });
    }
    accrue = () => {
        const current = performance.now();
        if (this.visible) {
            this.snapshot.total += current - this.last;
            for (const k of this.onscreen) {
                if (!(k in this.snapshot.answered))
                    this.snapshot.ticks[k] = (this.snapshot.ticks[k] || 0) + current - this.last;
            }
        }
        this.last = current;
        this.visible = document.visibilityState === "visible";
    };
    checkpoint = () => {
        if (!this.cleared) {
            this.accrue();
            storage.write(this.key, this.snapshot);
        }
    };
    start(form) {
        if (this.supported) {
            this.observer = new IntersectionObserver(entries => {
                this.accrue();
                for (const entry of entries) {
                    const key = entry.target.dataset.question;
                    if (key && entry.isIntersecting && entry.intersectionRatio >= .5)
                        this.onscreen.add(key);
                    else if (key)
                        this.onscreen.delete(key);
                }
            }, { threshold: [.5] });
            form.querySelectorAll("[data-question]").forEach(node => this.observer?.observe(node));
        }
        document.addEventListener("visibilitychange", this.checkpoint);
        window.addEventListener("pagehide", this.checkpoint);
        this.timer = setInterval(this.checkpoint, 900);
    }
    answered(key) {
        this.accrue();
        if (!(key in this.snapshot.answered) && this.snapshot.ticks[key] != null) {
            this.snapshot.answered[key] = this.snapshot.ticks[key];
        }
        storage.write(this.key, this.snapshot);
    }
    payload(keys) {
        this.checkpoint();
        return { questionnaire_ms: duration(this.snapshot.total),
            question_ms: Object.fromEntries(keys.map(key => [key, this.snapshot.answered[key] == null ? null : duration(this.snapshot.answered[key])])),
        };
    }
    stop() {
        this.checkpoint();
        this.observer?.disconnect();
        document.removeEventListener("visibilitychange", this.checkpoint);
        window.removeEventListener("pagehide", this.checkpoint);
        if (this.timer != null)
            clearInterval(this.timer);
    }
    clear() {
        this.cleared = true;
        this.stop();
        storage.remove(this.key);
    }
}
