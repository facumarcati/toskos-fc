import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

const source = fs.readFileSync(new URL("../src/public/js/matchesPagination.js", import.meta.url), "utf8");

function setup(fetch) {
  const listeners = {};
  const link = { href: "https://example.test/matches?season=2026&page=2", hidden: false };
  const status = {};
  const previousHeading = { dataset: { monthHeading: "octubre 2026" } };
  const heading = { dataset: { monthHeading: "octubre 2026" }, remove() { this.removed = true; } };
  let appended = false;
  let observed;
  const pagination = { remove() {} };
  const batch = { querySelector: () => heading, querySelectorAll: () => [], animate() {} };
  const content = {
    querySelector(selector) {
      if (selector === "[data-matches-next]") return appended ? null : link;
      if (selector === "[data-matches-page-status]") return status;
      if (selector === "[data-matches-pagination]") return pagination;
      if (selector === "#matchesList") return { append() { appended = true; } };
    },
    querySelectorAll: (selector) => selector === "[data-month-heading]" ? [previousHeading] : [],
    addEventListener() {},
  };
  class Observer {
    constructor(callback) { observed = callback; }
    observe() {}
    disconnect() {}
  }
  const context = {
    document: { getElementById: () => content, addEventListener: (event, callback) => { listeners[event] = callback; } },
    window: { IntersectionObserver: Observer, matchMedia: () => ({ matches: false }), addEventListener() {} },
    IntersectionObserver: Observer, location: { hash: "" }, AbortController, setTimeout, clearTimeout, fetch,
    DOMParser: class { parseFromString() { return { querySelector: (selector) => selector === "[data-matches-batch]" ? batch : pagination }; } },
  };
  vm.runInNewContext(source, context);
  return { link, status, heading, listeners, load: () => observed([{ isIntersecting: true }]), appended: () => appended };
}

test("scrolling fetches one batch at a time and suppresses duplicate month headings", async () => {
  let calls = 0;
  let complete;
  const app = setup(() => { calls++; return new Promise((resolve) => { complete = resolve; }); });
  app.load();
  app.load();
  assert.equal(calls, 1);
  complete({ ok: true, text: async () => "cards" });
  await new Promise(setImmediate);
  assert.equal(app.appended(), true);
  assert.equal(app.heading.removed, true);
});

test("changing filters prevents an older in-flight batch from entering the replacement list", async () => {
  let complete;
  const app = setup(() => new Promise((resolve) => { complete = resolve; }));
  app.load();
  app.listeners["matches:loading"]();
  complete({ ok: true, text: async () => "stale cards" });
  await new Promise(setImmediate);
  assert.equal(app.appended(), false);
  app.listeners["matches:updated"]();
  assert.equal(app.link.hidden, false);
});
