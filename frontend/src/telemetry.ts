import { storage } from "./api.js";

export type Interaction = {
  id: string; kind: string; at_ms: number; active_ms?: number | null;
  disclosure_ms?: number | null; depth?: number;
};
type AdSnapshot = {
  started: number; active: number; disclosure: number; events: Interaction[]; ended: boolean;
};
const maxMs = 86_400_000;
const duration = (ms: number) => Math.round(Math.min(maxMs, Math.max(0, ms)));

export class AdClock {
  private snapshot: AdSnapshot;
  private previous = performance.now();
  private cardVisible = false;
  private labelVisible = false;
  private covered = false;
  private observer: IntersectionObserver | undefined;
  private labelObserver: IntersectionObserver | undefined;
  private registeredLabel: Element | null = null;
  private lastScroll = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private supportsVisibility = typeof IntersectionObserver !== "undefined";
  private key: string;

  constructor(id: string) {
    this.key = "adlab-ad-" + id;
    this.snapshot = storage.read<AdSnapshot>(this.key, {
      started: Date.now(), active: 0, disclosure: 0, events: [], ended: false,
    });
  }

  get hasEnded() { return this.snapshot.ended; }
  get events() { return [...this.snapshot.events]; }
  private get visible() { return this.cardVisible && !this.covered && document.visibilityState === "visible"; }

  private accrue = () => {
    const current = performance.now();
    if (this.visible && !this.snapshot.ended) {
      this.snapshot.active += current - this.previous;
      if (this.labelVisible) this.snapshot.disclosure += current - this.previous;
    }
    this.previous = current;
  };

  private visibility = () => {
    // visibilitychange fires after state changes, so accrue using the previous state.
    const current = performance.now();
    if (document.visibilityState === "hidden" && this.cardVisible && !this.covered && !this.snapshot.ended) {
      this.snapshot.active += current - this.previous;
      if (this.labelVisible) this.snapshot.disclosure += current - this.previous;
    }
    this.previous = current;
    this.persist();
  };

  private persist = () => storage.write(this.key, this.snapshot);
  private pagehide = () => { this.accrue(); this.persist(); };

  private scroll = () => {
    const now = performance.now();
    if (!this.visible || now - this.lastScroll < 250) return;
    this.lastScroll = now;
    const height = document.documentElement.scrollHeight - window.innerHeight;
    this.record("scroll", { depth: height > 0 ? Math.max(0, Math.min(1, window.scrollY / height)) : 0 });
  };

  start(card: Element) {
    if (!this.snapshot.events.length) this.record("ad_start");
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

  observeLabel = (element: Element | null) => {
    this.registeredLabel = element;
    this.labelObserver?.disconnect();
    this.accrue();
    this.labelVisible = false;
    if (!element || !this.supportsVisibility || this.snapshot.ended) return;
    this.labelObserver = new IntersectionObserver(([entry]) => {
      this.accrue();
      this.labelVisible = entry.isIntersecting && entry.intersectionRatio >= .5;
    }, { threshold: [0, .5] });
    this.labelObserver.observe(element);
  };

  cover(value: boolean) {
    this.accrue();
    this.covered = value;
  }

  record(kind: string, extra: Partial<Interaction> = {}) {
    if (this.snapshot.ended || this.snapshot.events.length >= 1199) return;
    this.snapshot.events.push({ id: crypto.randomUUID(), kind, at_ms: duration(Date.now() - this.snapshot.started), ...extra });
    this.persist();
  }

  end() {
    if (this.snapshot.ended) return;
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
    if (this.timer != null) clearInterval(this.timer);
  }

  clear() {
    this.stop();
    storage.remove(this.key);
  }
}

type QuestionSnapshot = {
  total: number; ticks: Record<string, number>; answered: Record<string, number>;
};
export class QuestionClock {
  private snapshot: QuestionSnapshot;
  private last = performance.now();
  private visible = document.visibilityState === "visible";
  private onscreen = new Set<string>();
  private observer?: IntersectionObserver;
  private timer?: ReturnType<typeof setInterval>;
  private key: string;
  private supported = typeof IntersectionObserver !== "undefined";
  private cleared = false;

  constructor(id: string) {
    this.key = "adlab-questions-" + id;
    this.snapshot = storage.read<QuestionSnapshot>(this.key, { total: 0, ticks: {}, answered: {} });
  }

  private accrue = () => {
    const current = performance.now();
    if (this.visible) {
      this.snapshot.total += current - this.last;
      for (const k of this.onscreen) {
        if (!(k in this.snapshot.answered)) this.snapshot.ticks[k] = (this.snapshot.ticks[k] || 0) + current - this.last;
      }
    }
    this.last = current;
    this.visible = document.visibilityState === "visible";
  };

  private checkpoint = () => {
    if (!this.cleared) { this.accrue(); storage.write(this.key, this.snapshot); }
  };

  start(form: Element) {
    if (this.supported) {
      this.observer = new IntersectionObserver(entries => {
        this.accrue();
        for (const entry of entries) {
          const key = (entry.target as HTMLElement).dataset.question;
          if (key && entry.isIntersecting && entry.intersectionRatio >= .5) this.onscreen.add(key);
          else if (key) this.onscreen.delete(key);
        }
      }, { threshold: [.5] });
      form.querySelectorAll("[data-question]").forEach(node => this.observer?.observe(node));
    }
    document.addEventListener("visibilitychange", this.checkpoint);
    window.addEventListener("pagehide", this.checkpoint);
    this.timer = setInterval(this.checkpoint, 900);
  }

  answered(key: string) {
    this.accrue();
    if (!(key in this.snapshot.answered) && this.snapshot.ticks[key] != null) {
      this.snapshot.answered[key] = this.snapshot.ticks[key];
    }
    storage.write(this.key, this.snapshot);
  }

  payload(keys: string[]) {
    this.checkpoint();
    return { questionnaire_ms: duration(this.snapshot.total),
      question_ms: Object.fromEntries(keys.map(key =>
        [key, this.snapshot.answered[key] == null ? null : duration(this.snapshot.answered[key])])),
    };
  }

  stop() {
    this.checkpoint();
    this.observer?.disconnect();
    document.removeEventListener("visibilitychange", this.checkpoint);
    window.removeEventListener("pagehide", this.checkpoint);
    if (this.timer != null) clearInterval(this.timer);
  }

  clear() {
    this.cleared = true;
    this.stop();
    storage.remove(this.key);
  }
}
