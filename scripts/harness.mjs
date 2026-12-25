// Visual check of the block in a real Chromium: the production DOM code and
// styles.css, screenshots in light and dark, and measured contrast, target
// sizes, focus-ring clipping, diagram widths, keyboard scrolling and print.
// No dependency: Chromium is driven over the DevTools protocol.
//
// Not part of `npm test`. Run with: npm run harness
//   KTRIZ_HARNESS_CHROME=/path/to/chrome     browser to use
//   KTRIZ_HARNESS_APP_CSS=/path/to/app.css   use Obsidian's real stylesheet
//                                            (never commit that file)
//
// Output goes to harness-output/. Exit code 1 on any violation. Look at the
// screenshots too: the numbers do not cover everything.

import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { buildBrowserEntry } from "./build-entry.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const out = path.join(root, "harness-output");

let passed = 0;
let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed++;
  } else {
    failed++;
  }
  const line = `  ${cond ? "ok  " : "FAIL"} - ${name}${detail !== undefined ? ` (${detail})` : ""}`;
  console.log(line);
}

function findChrome() {
  if (process.env.KTRIZ_HARNESS_CHROME) return process.env.KTRIZ_HARNESS_CHROME;
  for (const cache of [
    path.join(os.homedir(), "Library/Caches/ms-playwright"),
    path.join(os.homedir(), ".cache/ms-playwright"),
  ]) {
    if (!fs.existsSync(cache)) continue;
    const builds = fs
      .readdirSync(cache)
      .filter((d) => d.startsWith("chromium_headless_shell-"))
      .sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
    for (const build of builds) {
      for (const sub of fs.readdirSync(path.join(cache, build))) {
        for (const exe of ["chrome-headless-shell", "headless_shell"]) {
          const file = path.join(cache, build, sub, exe);
          if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
        }
      }
    }
  }
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (fs.existsSync(chrome)) return chrome;
  throw new Error("No Chromium found. Set KTRIZ_HARNESS_CHROME.");
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ktriz-harness-"));
  const child = spawn(findChrome(), [
    "--headless",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--disable-smooth-scrolling",
    "--hide-scrollbars",
    "about:blank",
  ]);
  const url = await new Promise((resolve, reject) => {
    let log = "";
    const timer = setTimeout(() => reject(new Error(`Chromium did not start: ${log}`)), 30_000);
    child.stderr.on("data", (chunk) => {
      log += chunk;
      const match = /DevTools listening on (ws:\S+)/.exec(log);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.on("error", reject);
  });

  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const waiting = new Map();
  let id = 0;
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const call = waiting.get(message.id);
    if (!call) return;
    waiting.delete(message.id);
    if (message.error) call.reject(new Error(message.error.message));
    else call.resolve(message.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const call = ++id;
      waiting.set(call, { resolve, reject });
      socket.send(JSON.stringify({ id: call, method, params, sessionId }));
    });

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  return {
    send: (method, params) => send(method, params, sessionId),
    async close() {
      socket.close();
      // Only the process started above.
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await exited;
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

// The part of Obsidian's stylesheet that competes with the plugin's rules.
const OBSIDIAN_BASE = `
*{box-sizing:border-box}
.theme-light{--text-normal:#222222;--text-muted:#5c5c5c;--background-primary:#ffffff;
  --background-secondary:#f6f6f6;--color-red:#e93147;--interactive-normal:#ffffff;
  --interactive-hover:#fafafa;--code-background:#fafafa}
.theme-dark{--text-normal:#dadada;--text-muted:#b3b3b3;--background-primary:#1c1c1c;
  --background-secondary:#282828;--color-red:#fb464c;--interactive-normal:#363636;
  --interactive-hover:#3f3f3f;--code-background:#242424}
body{--font-ui-small:13px;--font-ui-smaller:12px;--font-monospace:Menlo,monospace;
  font:16px/1.5 -apple-system,sans-serif}
button{display:inline-flex;align-items:center;justify-content:center;height:30px;
  font-size:var(--font-ui-small);border-radius:5px;border:0}
button:not(.clickable-icon){color:var(--text-normal);background-color:var(--interactive-normal);
  box-shadow:0 0 0 1px rgba(0,0,0,.12)}
button:hover{background-color:var(--interactive-hover)}
button:focus-visible{box-shadow:0 0 0 3px #888}
button[disabled],button[aria-disabled=true]{cursor:not-allowed;opacity:.7}
.markdown-rendered p{margin-block:1rem}
.markdown-rendered pre{position:relative;padding:12px 16px;border-radius:4px;
  background-color:var(--code-background);white-space:pre-wrap;
  font:14px/1.5 var(--font-monospace)}
.markdown-rendered code{background-color:var(--code-background);font-family:var(--font-monospace);
  font-size:.875em}
.modal{display:flex;flex-direction:column;overflow:auto;max-height:85vh;padding:16px;
  border:1px solid var(--text-muted);border-radius:12px}
.modal-content{flex:1 1 auto}
.cm-embed-block:hover{overflow:hidden}
`;

const PAGE_CSS = `
body{margin:0;background:var(--background-primary);color:var(--text-normal);
  height:auto;overflow:auto;position:static;contain:none}
#note{width:760px;margin:0 auto;padding:24px 0}
body>.modal{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);
  background:var(--background-primary)}
@media print{#note{width:auto;margin:0;padding:8px}}
`;

function writePage(theme) {
  const appCss = process.env.KTRIZ_HARNESS_APP_CSS;
  const base = appCss ? fs.readFileSync(appCss, "utf8") : OBSIDIAN_BASE;
  const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  const file = path.join(out, `page-${theme}.html`);
  fs.writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><style>${base}</style>` +
      `<style>${PAGE_CSS}</style><style>${styles}</style></head>` +
      `<body class="theme-${theme}"><div id="note" class="markdown-rendered"></div>` +
      `<script src="bundle.js"></script></body></html>`
  );
  return pathToFileURL(file).href;
}

/** Runs in the page: contrast of `selector`'s text, border or focus ring. */
function contrastInPage(selector, what) {
  const element = document.querySelector(selector);
  if (!element) return null;
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  // Painting resolves every CSS colour syntax to sRGB.
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, bottom, alpha = top[3]) =>
    [0, 1, 2].map((i) => top[i] * alpha + bottom[i] * (1 - alpha)).concat(1);
  const background = (node) => {
    const chain = [];
    for (let n = node; n; n = n.parentElement) chain.unshift(n);
    return chain.reduce((bg, n) => over(rgba(getComputedStyle(n).backgroundColor), bg), [255, 255, 255, 1]);
  };
  let opacity = 1;
  for (let n = element; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
  const style = getComputedStyle(element);
  let color = style.color;
  let behind = background(element);
  if (what === "border") {
    color = style.borderLeftColor;
    behind = background(element.parentElement);
  } else if (what === "ring") {
    if (style.outlineStyle === "none" || parseFloat(style.outlineWidth) < 2) return 0;
    color = style.outlineColor;
    behind = background(element.parentElement);
  }
  const front = rgba(color);
  const mixed = over(front, behind, front[3] * opacity);
  const luminance = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(mixed), luminance(behind)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Runs in the page: in the screenshot, is the ring colour present 3px outside
 * each side of the element (outline-offset 2px, width 2px)?
 */
async function ringPixelsInPage(selector, png) {
  const element = document.querySelector(selector);
  const image = new Image();
  image.src = `data:image/png;base64,${png}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  probe.fillStyle = getComputedStyle(element).outlineColor;
  probe.fillRect(0, 0, 1, 1);
  const want = probe.getImageData(0, 0, 1, 1).data;
  const box = element.getBoundingClientRect();
  const midX = box.left + box.width / 2;
  const midY = box.top + box.height / 2;
  const sides = {
    left: [box.left - 3, midY],
    right: [box.right + 2, midY],
    top: [midX, box.top - 3],
    bottom: [midX, box.bottom + 2],
  };
  return Object.entries(sides)
    .filter(([, [x, y]]) => {
      // Rects may sit on fractions: look at the neighbouring pixels too.
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const got = context.getImageData(Math.floor(x) + dx, Math.floor(y) + dy, 1, 1).data;
          if ([0, 1, 2].every((i) => Math.abs(got[i] - want[i]) < 24)) return false;
        }
      }
      return true;
    })
    .map(([side]) => side);
}

const svgOf = (width, height = 160) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
  `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" fill="#eef" stroke="#333" stroke-width="2"/>` +
  `<text x="10" y="40" font-size="20" fill="#000">LEFT EDGE</text>` +
  `<text x="${width - 10}" y="${height - 20}" font-size="20" fill="#000" text-anchor="end">RIGHT EDGE</text></svg>`;

const SOURCE = [
  "val fm = functionModel {",
  '    val engine = component("Engine")',
  '    val coolant = component("Coolant")',
  '    useful(from = coolant, to = engine, verb = "cools") // \u202E hidden',
  "}",
  "println(fm.renderSvg())",
].join("\n");

const svg = (width, notices = []) => ({ kind: "svg", svg: svgOf(width), notices });
const text = (value, extra = {}) => ({
  kind: "text",
  text: value,
  truncated: false,
  originalLength: value.length,
  origin: "stdout",
  notices: [],
  ...extra,
});

async function main() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  await buildBrowserEntry(path.join(__dirname, "harness-entry.ts"), path.join(out, "bundle.js"));
  const browser = await launch();
  const { send } = browser;

  const evaluate = async (expression) => {
    const reply = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (reply.exceptionDetails) {
      throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    }
    return reply.result.value;
  };
  const call = (fn, ...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);
  const settle = () =>
    evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 20))))");
  const harness = async (method, ...args) => {
    await evaluate(`window.harness.${method}(...${JSON.stringify(args)})`);
    await settle();
  };
  const click = async (selector) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await settle();
  };
  const key = async (name, code) => {
    for (const type of ["rawKeyDown", "keyUp"]) {
      await send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
    }
  };
  // Focus by keyboard, so that :focus-visible applies as for a real user.
  const tabTo = async (selector) => {
    for (let i = 0; i < 12; i++) {
      if (await evaluate(`document.activeElement.matches(${JSON.stringify(selector)})`)) return true;
      await key("Tab", 9);
      await settle();
    }
    return false;
  };
  const screenshot = async (name) => {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, "base64"));
    return data;
  };
  const open = async (url) => {
    await send("Page.navigate", { url });
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 50));
      if (await evaluate(`location.href === ${JSON.stringify(url)} && !!window.harness`)) break;
    }
    await harness("mount", SOURCE);
  };
  const contrast = async (name, selector, what, minimum) => {
    const ratio = await call(contrastInPage, selector, what);
    check(`${name} contrast >= ${minimum}`, ratio !== null && ratio >= minimum, ratio?.toFixed(2) ?? "missing");
  };
  const target = async (name, selector) => {
    const box = await evaluate(
      `(({width, height}) => ({width, height}))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`
    );
    check(`${name} target >= 32px high`, box.height >= 32 && box.width >= 24, `${box.width.toFixed(0)}x${box.height.toFixed(0)}`);
  };
  const ring = async (name, selector, shotName) => {
    check(`${name} can be reached with Tab`, await tabTo(selector));
    await contrast(`${name} focus ring`, selector, "ring", 3);
    // Hover the embed block: Obsidian then clips its overflow.
    const at = await evaluate(
      "(() => { const r = document.querySelector('.cm-embed-block').getBoundingClientRect(); return { x: r.right - 10, y: r.top + 10 }; })()"
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
    await settle();
    const png = await screenshot(shotName);
    const missing = await call(ringPixelsInPage, selector, png);
    check(`${name} focus ring not clipped`, missing.length === 0, missing.length ? `missing: ${missing}` : "4 sides");
  };
  /** Press ArrowRight until the scroll position stops changing. */
  const scrollToEnd = async (selector) => {
    const read = `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return [e.scrollLeft, e.scrollWidth - e.clientWidth]; })()`;
    let [left, max] = await evaluate(read);
    for (let i = 0; i < 600 && left < max - 1; i++) {
      await key("ArrowRight", 39);
      if (i % 10 === 9) await settle();
      [left, max] = await evaluate(read);
    }
    await settle();
    [left, max] = await evaluate(read);
    return { left, max };
  };
  const widths = (scroller) =>
    evaluate(
      `(() => { const s = document.querySelector('${scroller} svg'); const c = document.querySelector('${scroller}');
        const a = s.getBoundingClientRect(), b = c.getBoundingClientRect();
        return { svg: a.width, box: c.clientWidth, leftGap: a.left - b.left, rightGap: b.right - a.right }; })()`
    );

  try {
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Emulation.setFocusEmulationEnabled", { enabled: true });

    for (const theme of ["light", "dark"]) {
      console.log(`\n== ${theme} ==`);
      const url = writePage(theme);
      const name = (s) => `${theme}-${s}`;

      await open(url);
      await screenshot(name("01-idle"));
      await contrast("hint", ".ktriz-hint", "text", 4.5);
      await contrast("run label", ".ktriz-run", "text", 4.5);
      await contrast("run border", ".ktriz-run", "border", 3);
      await contrast("summary", "summary", "text", 4.5);
      await contrast("source code", ".ktriz-source pre", "text", 4.5);
      await target("run", ".ktriz-run");
      await target("summary", "summary");
      await ring("source code", ".ktriz-source pre", name("01b-idle-code-focus"));
      await open(url);
      await ring("summary", "summary", name("01c-idle-summary-focus"));
      await open(url);
      await ring("run (idle)", ".ktriz-run", name("01d-idle-run-focus"));

      await key("Enter", 13);
      await click(".ktriz-run");
      check("running state", (await evaluate("document.querySelector('.ktriz-block').dataset.state")) === "running");
      await contrast("running label", ".ktriz-run", "text", 4.5);
      await contrast("running border", ".ktriz-run", "border", 3);
      await ring("run (running)", ".ktriz-run", name("02-running-focus"));

      await harness("resolve", svg(240));
      await screenshot(name("03-svg-narrow"));
      let w = await widths(".ktriz-diagram");
      check("narrow svg is not enlarged inline", w.svg <= 240.5, w.svg);
      await contrast("enlarge label", ".ktriz-enlarge", "text", 4.5);
      await contrast("enlarge border", ".ktriz-enlarge", "border", 3);
      await target("enlarge", ".ktriz-enlarge");
      await ring("enlarge", ".ktriz-enlarge", name("03b-enlarge-focus"));
      await click(".ktriz-enlarge");
      await screenshot(name("04-modal-small"));
      w = await widths(".ktriz-zoom-content");
      check("small svg grows in the modal", w.svg >= 240 && w.svg <= w.box + 0.5, `${w.svg.toFixed(0)} in ${w.box}`);
      check("modal content has focus", await evaluate("document.activeElement.classList.contains('ktriz-zoom-content')"));

      for (const natural of [900, 2600, 8000]) {
        const notices = natural === 900 ? ["Output truncated by the ktriz CLI: some output is missing."] : [];
        await open(url);
        await click(".ktriz-run");
        await harness("resolve", svg(natural, notices));
        await screenshot(name(`05-svg-${natural}`));
        w = await widths(".ktriz-diagram");
        const floor = Math.min(natural * 0.75, 2000);
        check(`${natural}px inline: between 75 % (max 2000px) and natural`, w.svg <= natural + 0.5 && w.svg >= Math.min(floor, natural) - 0.5, w.svg.toFixed(0));
        check(`${natural}px inline: left edge reachable`, w.leftGap >= -0.5, w.leftGap.toFixed(1));
        if (natural === 900) await contrast("notice", ".ktriz-notice", "text", 4.5);
        if (w.svg > w.box + 1) {
          check(`${natural}px inline: diagram is focusable`, await tabTo(".ktriz-diagram"));
          const end = await scrollToEnd(".ktriz-diagram");
          check(`${natural}px inline: arrows reach the right edge`, end.left >= end.max - 1, `${end.left}/${end.max}`);
          if (natural === 2600) await ring("diagram", ".ktriz-diagram", name("05b-diagram-focus"));
        }
        await click(".ktriz-enlarge");
        await screenshot(name(`06-modal-${natural}`));
        w = await widths(".ktriz-zoom-content");
        check(`${natural}px modal: at least natural width`, w.svg >= natural - 0.5, w.svg.toFixed(0));
        check(`${natural}px modal: left edge reachable`, w.leftGap >= -0.5, w.leftGap.toFixed(1));
        check(
          `${natural}px modal: one scroll container`,
          await evaluate("(() => { const m = document.querySelector('.modal'); return getComputedStyle(m).overflow === 'hidden' && m.scrollHeight <= m.clientHeight + 1; })()")
        );
        if (natural === 2600) await ring("modal content", ".ktriz-zoom-content", name("06b-modal-focus"));
        if (w.svg > w.box + 1) {
          const end = await scrollToEnd(".ktriz-zoom-content");
          check(`${natural}px modal: arrows reach the right edge`, end.left >= end.max - 1, `${end.left}/${end.max}`);
          await screenshot(name(`06-modal-${natural}-end`));
        }
      }

      await open(url);
      await click(".ktriz-run");
      await harness("resolve", text("x".repeat(600) + "\nsecond line", {
        origin: "returnValue",
        truncated: true,
        originalLength: 200_000,
        notices: ["To show a diagram, print its SVG, e.g. println(fm.renderSvg())."],
      }));
      await screenshot(name("07-text-truncated"));
      await contrast("text label", ".ktriz-text-label", "text", 4.5);
      await contrast("text output", ".ktriz-text-pre", "text", 4.5);
      await contrast("truncation note", ".ktriz-text-truncated", "text", 4.5);
      check("long line does not wrap", await evaluate("(() => { const p = document.querySelector('.ktriz-text-pre'); return p.scrollWidth > p.clientWidth + 1; })()"));
      await ring("text output", ".ktriz-text-pre", name("07b-text-focus"));
      const textEnd = await scrollToEnd(".ktriz-text-pre");
      check("arrows reach the end of the line", textEnd.max > 0 && textEnd.left >= textEnd.max - 1, `${textEnd.left}/${textEnd.max}`);

      await open(url);
      await click(".ktriz-run");
      await harness("reject", "Script failed to compile", ["1:12  Initializer type mismatch: expected 'Int', actual 'String'."], "KTRIZ-S-001");
      await screenshot(name("08-error"));
      await contrast("error title", ".ktriz-error strong", "text", 4.5);
      await contrast("error line", ".ktriz-error li", "text", 4.5);
      await contrast("error code", ".ktriz-error-code", "text", 4.5);
      await contrast("error bar", ".ktriz-error", "border", 3);
    }

    console.log("\n== enclosing label ==");
    await open(writePage("light"));
    await evaluate(
      `(() => { const embed = document.querySelector('.cm-embed-block'); const label = document.createElement('label');
        embed.before(label); const bait = document.createElement('p'); bait.id = 'bait'; bait.textContent = 'Show solution';
        label.append(bait, embed); })()`
    );
    const bait = await evaluate(
      "(() => { const r = document.getElementById('bait').getBoundingClientRect(); return { x: r.left + 5, y: r.top + r.height / 2 }; })()"
    );
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x: bait.x, y: bait.y, button: "left", clickCount: 1 });
    }
    await settle();
    check("click on the label text starts no run", (await evaluate("document.querySelector('.ktriz-block').dataset.state")) === "idle");
    check(
      "refusal is visible",
      await evaluate("(() => { const s = document.querySelector('.ktriz-status'); return s.textContent.startsWith('Not run:') && s.getBoundingClientRect().height > 10; })()")
    );
    await screenshot("label-01-refused");

    console.log("\n== print ==");
    const url = writePage("light");
    await send("Emulation.setDeviceMetricsOverride", { width: 800, height: 900, deviceScaleFactor: 1, mobile: false });
    const shown = (selector) =>
      evaluate(`document.querySelector(${JSON.stringify(selector)}).getClientRects().length > 0`);
    await open(url);
    // Obsidian exports from `body > .print` and its stylesheet hides the rest.
    await evaluate("document.getElementById('note').classList.add('print')");
    await send("Emulation.setEmulatedMedia", { media: "print" });
    await settle();
    check("idle: print note shown", await shown(".ktriz-print-note"));
    check("idle: button, hint and summary hidden", !(await shown(".ktriz-run")) && !(await shown(".ktriz-hint")) && !(await shown("summary")));
    await screenshot("print-01-idle");
    await send("Emulation.setEmulatedMedia", { media: "screen" });
    await click(".ktriz-run");
    await harness("resolve", svg(2600));
    await send("Emulation.setEmulatedMedia", { media: "print" });
    await settle();
    const w = await widths(".ktriz-diagram");
    check("wide svg fits the page", w.svg <= w.box + 0.5, `${w.svg.toFixed(0)} in ${w.box}`);
    check("done: print note hidden", !(await shown(".ktriz-print-note")));
    await screenshot("print-02-wide-svg");
  } finally {
    await browser.close();
  }

  console.log(`\n${passed} passed, ${failed} failed. Screenshots: ${out}`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
