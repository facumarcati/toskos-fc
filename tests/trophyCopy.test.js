import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

const source = fs.readFileSync(new URL("../src/public/js/trophyCopy.js", import.meta.url), "utf8");
function fixture(fail = false, colors = []) {
  let click;
  let rendered = false;
  let copied;
  const heading = { textContent: "Temporada 2026" };
  const symbol = { getAttribute: () => "0 0 48 60", innerHTML: '<path fill="currentColor"/><circle fill="none" stroke="currentColor"/>' };
  const medals = colors.map(() => ({ getAttribute: (key) => ({ width: "40", height: "50", class: "awards-medal" })[key], replaceWith(image) { this.image = image; } }));
  const uses = medals.map((svg) => ({ parentNode: svg, getAttribute: () => "#awards-medal" }));
  const clone = { hidden: true, style: {}, querySelector: (selector) => selector === "h2" ? heading : { remove() {} }, querySelectorAll: () => uses };
  const panel = { id: "awards-season-2026", append() {}, querySelectorAll: () => colors.map((color) => ({ getAttribute: () => "#awards-medal", closest: () => ({ color }) })) };
  const label = {};
  const button = { disabled: false, dataset: {}, closest: () => panel, querySelector: () => label };
  const timers = [];
  const feedback = [];
  const animation = { dataset: {}, setAttribute() {}, querySelector: () => label, remove() { this.removed = true; } };
  vm.runInNewContext(source, {
    document: { body: {}, getElementById: () => symbol, createElement: () => animation, addEventListener: (_name, fn) => { click = fn; } },
    window: { html2canvas: async (target, options) => {
      assert.equal(target, panel);
      rendered = true;
      options.onclone({ body: { style: {} }, documentElement: { style: {} }, getElementById: () => clone, createElement: () => ({}) });
      return { toBlob: (callback) => callback({ type: "image/png" }) };
    }, showToast: (...args) => feedback.push(args) },
    navigator: { clipboard: { write: async ([item]) => {
      if (fail) throw new Error("Clipboard denied");
      copied = await item.data["image/png"];
    } } },
    ClipboardItem: class { constructor(data) { this.data = data; } },
    getComputedStyle: (element) => ({ backgroundColor: "rgb(17, 20, 24)", color: element.color || "rgb(255, 255, 255)" }),
    setTimeout: (fn) => timers.push(fn),
    requestAnimationFrame: (fn) => fn(),
  });
  return { button, label, heading, clone, timers, feedback, animation, medals, rendered: () => rendered, copied: () => copied,
    copy: () => click({ target: { closest: () => button } }) };
}

test("trophy capture starts on demand, includes season and club, and confirms actual clipboard success", async () => {
  const app = fixture();
  assert.equal(app.rendered(), false);
  await app.copy();
  assert.equal(app.heading.textContent, "Toskos FC · Temporada 2026");
  assert.equal(app.clone.hidden, false);
  assert.equal(app.copied().type, "image/png");
  assert.equal(app.button.dataset.state, "copied");
  assert.equal(app.button.disabled, true);
  assert.equal(app.animation.dataset.state, "copied");
  assert.equal(app.animation.dataset.html2canvasIgnore, "true");
  assert.equal(app.label.textContent, "Imagen copiada");
  app.timers[0]();
  app.timers[1]();
  assert.equal(app.button.disabled, false);
  assert.equal(app.animation.removed, true);
});

test("exported medals store each podium color directly in their fills and strokes", async () => {
  const colors = ["rgb(232, 196, 92)", "rgb(174, 185, 200)", "rgb(189, 142, 105)"];
  const app = fixture(false, colors);
  await app.copy();
  app.medals.forEach((svg, index) => {
    const source = decodeURIComponent(svg.image.src);
    assert.ok(source.includes(`fill="${colors[index]}"`));
    assert.ok(source.includes(`stroke="${colors[index]}"`));
    assert.ok(source.includes('fill="none"'));
    assert.ok(!source.includes("currentColor"));
    assert.equal(svg.image.className, "awards-medal");
  });
});

test("failed trophy copy allows another attempt and never confirms success", async () => {
  const app = fixture(true);
  await app.copy();
  assert.equal(app.button.disabled, false);
  assert.equal(app.button.dataset.state, undefined);
  assert.equal(app.animation.removed, true);
  assert.notEqual(app.animation.dataset.state, "copied");
  assert.equal(app.feedback[0][1], "error");
  assert.equal(app.timers.length, 0);
});
