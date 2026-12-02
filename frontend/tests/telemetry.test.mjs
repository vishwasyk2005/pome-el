import assert from "node:assert/strict";
import test from "node:test";
import { AdClock, QuestionClock } from "../dist/js/telemetry.js";

const points = new Map();
const store = new Map();
const document = new EventTarget();
const window = new EventTarget();
let elapsed = 0;
const advance = ms => { elapsed += ms; };
const setVisibility = state => {
  document.visibilityState = state;
  document.dispatchEvent(new Event("visibilitychange"));
};
const observe = (element, ratio) => points.get(element)(
  [{ target: element, intersectionRatio: ratio, isIntersecting: ratio > 0 }],
);
Object.assign(document, { visibilityState: "visible", documentElement: { scrollHeight: 1600 } });
Object.assign(window, { innerHeight: 720, scrollY: 0 });
Object.assign(globalThis, { document, window,
  IntersectionObserver: class {
    constructor(fn) { this.callback = fn; this.entries = new Set(); }
    observe(node) { points.set(node, this.callback); this.entries.add(node); }
    disconnect() { for (const element of this.entries) points.delete(element); }
  },
});
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: key => store.get(key), setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
} });
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => elapsed } });
const realDateNow = Date.now;
Date.now = () => 1000 + elapsed;

test("active and disclosure time exclude the hidden tab, cover dialog and offscreen card", () => {
  const card = {};
  const label = {};
  const clock = new AdClock("exposure-1");
  clock.start(card);
  observe(card, .5);
  advance(200);
  clock.record("menu_open");
  clock.observeLabel(label);
  observe(label, 1);
  advance(300);
  setVisibility("hidden");
  advance(900);
  setVisibility("visible");
  advance(500);
  clock.cover(true);
  advance(500);
  clock.cover(false);
  observe(card, .1);
  advance(800);
  clock.end();
  const last = clock.events.at(-1);
  assert.deepEqual([last.at_ms, last.active_ms, last.disclosure_ms], [3200, 1000, 800]);
  assert.equal(clock.events[1].kind, "menu_open");
  assert.equal(clock.events[1].at_ms, 200);
  assert.equal(new Set(clock.events.map(event => event.id)).size, clock.events.length);
  clock.stop();
  assert.deepEqual(new AdClock("exposure-1").events, clock.events);
  clock.clear();
});

test("item timing counts visible-tab time before its first answer", () => {
  setVisibility("visible");
  const item = { dataset: { question: "t1" } };
  const clock = new QuestionClock("survey-1");
  clock.start({ querySelectorAll: () => [item] });
  observe(item, .75);
  advance(150);
  setVisibility("hidden");
  advance(1200);
  setVisibility("visible");
  advance(250);
  clock.answered("t1");
  advance(100);
  clock.answered("t1");
  assert.deepEqual(clock.payload(["t1", "t2"]), { questionnaire_ms: 500, question_ms: { t1: 400, t2: null } });
  clock.clear();
  Date.now = realDateNow;
});
