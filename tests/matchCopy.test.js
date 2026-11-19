import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

const source = fs.readFileSync(new URL("../src/public/js/matchCopy.js", import.meta.url), "utf8");

function setup(write) {
  const button = { disabled: false };
  const card = { id: "match-example", dataset: {}, querySelector: () => button, append(value) { this.feedback = value; } };
  const label = {};
  const feedback = { dataset: {}, setAttribute() {}, querySelector: () => label, remove() { this.removed = true; } };
  const timers = [];
  const errors = [];
  let options;
  const context = {
    window: { showToast: (...args) => errors.push(args) },
    document: { body: {}, getElementById: () => card, createElement: () => feedback },
    getComputedStyle: () => ({ backgroundColor: "rgb(16, 19, 23)" }),
    html2canvas: async (_card, config) => { options = config; return { toBlob: (cb) => cb({ type: "image/png" }) }; },
    navigator: { clipboard: { write } },
    ClipboardItem: class { constructor(data) { this.data = data; } },
    setTimeout: (callback) => timers.push(callback),
    requestAnimationFrame: (callback) => callback(),
  };
  vm.runInNewContext(source, context);
  return { ...context, card, button, feedback, label, timers, errors, options: () => options };
}

test("match copy confirms success only after clipboard write and excludes feedback from the image", async () => {
  let finish;
  const app = setup(() => new Promise((resolve) => { finish = resolve; }));
  const copying = app.window.copyMatch("example");
  await new Promise(setImmediate);
  assert.equal(app.feedback.dataset.state, "copying");
  assert.equal(app.button.disabled, true);
  assert.equal(app.feedback.dataset.html2canvasIgnore, "true");
  let hidden = false;
  const footer = { style: {} };
  app.options().onclone({ documentElement: { style: {} }, body: { style: {} }, getElementById: () => ({
    querySelector: (selector) => selector === ".match-card-footer" ? footer : { remove() { hidden = true; } },
  }) });
  assert.equal(footer.style.display, "none");
  assert.equal(hidden, true);
  await app.window.copyMatch("example"); // Ignore a second click while busy.
  finish();
  await copying;
  assert.equal(app.feedback.dataset.state, "copied");
  assert.equal(app.label.textContent, "Imagen copiada");
  app.timers.shift()();
  app.timers.shift()();
  assert.equal(app.feedback.removed, true);
  assert.equal(app.button.disabled, false);
  assert.equal(app.card.dataset.copying, undefined);
});

test("failed clipboard copy clears feedback and permits retry without a success check", async () => {
  const app = setup(async () => { throw new Error("Clipboard unavailable"); });
  await app.window.copyMatch("example");
  assert.equal(app.feedback.dataset.state, "copying");
  assert.equal(app.feedback.removed, true);
  assert.equal(app.button.disabled, false);
  assert.equal(app.card.dataset.copying, undefined);
  assert.equal(app.errors[0][1], "error");
  assert.equal(app.timers.length, 0);
});
