// Verifies that a ktriz block only runs on an explicit click, and the states,
// focus and keyboard behaviour of src/KtrizBlock.ts, on jsdom. The last part
// drives the real main.ts with a spied child_process.execFile.
//
// Run with: npm run verify:block

import { JSDOM } from "jsdom";
import { createRequire } from "module";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";
import os from "os";
import childProcess from "child_process";
import { buildEntry } from "./build-entry.mjs";
import { installObsidianDomPolyfills } from "./dom-polyfill.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let passed = 0;
let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    console.log(`  ok   - ${name}`);
    passed++;
  } else {
    console.error(`  FAIL - ${name}${detail !== undefined ? `: ${detail}` : ""}`);
    failed++;
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

async function main() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const { window } = dom;
  installObsidianDomPolyfills(window);
  global.window = window;
  global.document = window.document;
  global.DOMParser = window.DOMParser;
  global.Node = window.Node;

  const outFile = await buildEntry(
    path.join(__dirname, "verify-entry-block.ts"),
    path.join(os.tmpdir(), `ktriz-verify-block-${Date.now()}.cjs`),
    __dirname
  );
  const { KtrizBlockRunner, KtrizRenderError, KtrizPlugin, KtrizZoomModal } = require(outFile);

  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect/></svg>';
  const svgResult = () => ({ kind: "svg", svg: SVG, notices: [] });
  const textResult = () => ({
    kind: "text",
    text: "out",
    truncated: false,
    originalLength: 3,
    origin: "stdout",
    notices: [],
  });

  /** A runner whose runs are settled by the test. */
  function setup({ cliPath = "ktriz" } = {}) {
    const calls = [];
    const zooms = [];
    const settings = { cliPath };
    const runner = new KtrizBlockRunner({
      run: (source, cli) =>
        new Promise((resolve, reject) => calls.push({ source, cli, resolve, reject })),
      cliPath: () => settings.cliPath,
      openZoom: (svg, opener) => zooms.push({ svg, opener }),
    });
    const mount = (source) => {
      const el = window.document.body.appendChild(window.document.createElement("div"));
      runner.mount(source, el);
      const q = (s) => el.querySelector(s);
      return {
        el,
        q,
        get block() { return q(".ktriz-block"); },
        get run() { return q(".ktriz-run"); },
        get enlarge() { return q(".ktriz-enlarge"); },
        get state() { return q(".ktriz-block").getAttribute("data-state"); },
        get status() { return q(".ktriz-status").textContent; },
        get details() { return q("details"); },
        get hint() { return q(".ktriz-hint"); },
      };
    };
    return { runner, calls, zooms, settings, mount };
  }

  async function finish(call, value = svgResult()) {
    call.resolve(value);
    await tick();
  }

  console.log("mount never runs");
  {
    const { runner, calls, mount } = setup();
    const v = mount("a()\n");
    mount("a()\n");
    check("idle after mount", v.state === "idle");
    check("no run after mounting twice", calls.length === 0);
    check("button and hint", v.run.textContent === "Render diagram" && !v.hint.hidden);
    check("code is open and complete", v.details.open && v.q("details pre").textContent === "a()\n");
    check("summary counts lines", v.q("summary").textContent === "Code (1 line)");
    check(
      "source pre is focusable and labelled",
      v.q("details pre").getAttribute("tabindex") === "0" &&
        v.q("details pre").getAttribute("role") === "group" &&
        v.q("details pre").getAttribute("aria-label") === "ktriz code"
    );
    check("status region exists and is empty", v.q('[role="status"]') !== null && v.status === "");
    check("buttons have no id", !v.run.id && !v.enlarge.id);
    check("run is described by the hint", v.run.getAttribute("aria-describedby") === v.hint.id && v.hint.id !== "");
    check("enlarge hidden", v.enlarge.hidden);
    check("print note marker", v.block.classList.contains("ktriz-block--empty"));
    check("empty source mounts nothing", mount("  \n").el.childElementCount === 0);

    v.run.click();
    calls[0].reject(new KtrizRenderError("Boom", ["x"]));
    await tick();
    mount("a()\n");
    check("no run after an error and a remount", calls.length === 1);

    for (let i = 0; i < 65; i++) {
      const x = mount(`s${i}()`);
      x.run.click();
      await tick();
      await finish(calls[calls.length - 1]);
    }
    const before = calls.length;
    const evicted = mount("s0()");
    check("evicted result is idle again", evicted.state === "idle");
    check("cached result is shown", mount("s64()").state === "done");
    runner.clear();
    check("idle after clear()", mount("s64()").state === "idle");
    check("no run from any of these mounts", calls.length === before, calls.length - before);
  }

  console.log("click, double click, second view, re-run, edited source");
  {
    const { calls, mount } = setup();
    const a = mount("x()");
    const runNode = a.run;
    a.run.focus();
    a.run.click();
    a.run.click();
    check("double click starts one run", calls.length === 1);
    check("source passed unchanged", calls[0].source === "x()");
    check(
      "running state",
      a.state === "running" && a.run.textContent === "Running…" &&
        a.run.getAttribute("aria-disabled") === "true" && !a.run.disabled &&
        a.status === "Running script…" && !a.hint.hidden && a.details.open
    );
    const b = mount("x()");
    check("a second view attaches to the run", b.state === "running" && calls.length === 1);
    await finish(calls[0]);
    check("both views show the result", a.q("svg") !== null && b.q("svg") !== null);
    check(
      "done state",
      a.state === "done" && a.run.textContent === "Re-run" && !a.run.hasAttribute("aria-disabled") &&
        a.hint.hidden && !a.details.open && a.status === "Diagram rendered." && !a.enlarge.hidden
    );
    check("print note marker gone", !a.block.classList.contains("ktriz-block--empty"));
    check("run button is the same node and keeps focus", a.run === runNode && window.document.activeElement === runNode);

    const cached = mount("x()");
    check(
      "cache hit is synchronous",
      cached.state === "done" && cached.q("svg") !== null && !cached.details.open &&
        cached.hint.hidden && cached.status === "" && cached.run.textContent === "Re-run"
    );
    check("edited source (one space) is idle", mount("x() ").state === "idle" && calls.length === 1);

    a.details.open = true;
    const oldResult = a.q(".ktriz-result");
    a.run.click();
    check("re-run starts a second run", calls.length === 2);
    check(
      "old result stays, busy, hint hidden",
      a.q(".ktriz-result") === oldResult && oldResult.getAttribute("aria-busy") === "true" &&
        a.q("svg") !== null && a.hint.hidden && !a.block.classList.contains("ktriz-block--empty")
    );
    await finish(calls[1], textResult());
    check("re-run replaces the result", a.q(".ktriz-result") !== oldResult && a.q("pre.ktriz-text-pre") !== null);
    check("re-run leaves details alone", a.details.open);
    check("text status, enlarge hidden", a.status === "Text output shown." && a.enlarge.hidden);
  }

  console.log("errors, focus, details, hint");
  {
    const { calls, settings, mount } = setup();
    const v = mount("e()");
    settings.cliPath = "/opt/ktriz\u202E";
    v.run.click();
    check("hint shows the changed, revealed CLI path", v.hint.textContent.endsWith(" CLI: /opt/ktriz\u2039U+202E\u203A"), v.hint.textContent);
    check("cliPath captured at click", calls[0].cli === "/opt/ktriz\u202E");
    calls[0].reject(new KtrizRenderError("Boom", ["x"]));
    await tick();
    check(
      "error state",
      v.state === "error" && v.status === "Rendering failed: Boom" && v.details.open &&
        v.run.textContent === "Re-run" && v.hint.hidden && v.enlarge.hidden
    );
    check("error box inside the result", v.q(".ktriz-result > .ktriz-error strong").textContent === "Boom");
    v.run.click();
    check("error is not cached", calls.length === 2);
    v.q("details pre").focus();
    await finish(calls[1]);
    check("focus inside details keeps it open", v.details.open && window.document.activeElement === v.q("details pre"));

    v.enlarge.focus();
    v.run.click();
    await finish(calls[2], textResult());
    check("focus moves to Run when Enlarge disappears", window.document.activeElement === v.run);
    v.q(".ktriz-text-pre").focus();
    v.run.click();
    await finish(calls[3]);
    check("focus moves to Run when the old result disappears", window.document.activeElement === v.run);

    v.run.click();
    await finish(calls[4], { kind: "svg", svg: "<svg><rect></svg>", notices: [] });
    check(
      "injection failure shows only the error",
      v.state === "error" && v.q(".ktriz-diagram") === null && v.q(".ktriz-error") !== null
    );
  }

  console.log("zoom");
  {
    const { calls, zooms, mount } = setup();
    const v = mount("z()");
    v.run.click();
    await finish(calls[0]);
    v.enlarge.click();
    v.q("svg").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    check("Enlarge and svg click both zoom", zooms.length === 2 && zooms.every((z) => z.opener === v.enlarge && z.svg === v.q("svg")));
    v.q(".ktriz-diagram").click();
    check("container click does not zoom", zooms.length === 2);

    const modal = new KtrizZoomModal({}, v.q("svg"), v.enlarge);
    modal.open();
    check(
      "modal content is focused, labelled and focusable",
      window.document.activeElement === modal.contentEl &&
        modal.contentEl.getAttribute("aria-label") === "Enlarged diagram" &&
        modal.contentEl.getAttribute("role") === "group" &&
        modal.contentEl.classList.contains("ktriz-scroll")
    );
    modal.close();
    await tick();
    check("focus returns to Enlarge", window.document.activeElement === v.enlarge);
  }

  console.log("clear() and dispose() during runs");
  {
    const { runner, calls, mount } = setup();
    const a = mount("c()");
    a.run.click();
    runner.clear();
    const b = mount("c()");
    check("after clear() a new view does not attach", b.state === "idle");
    b.run.click();
    check("and a new click starts again", calls.length === 2);
    await finish(calls[0]);
    check("old result is still shown", a.q("svg") !== null);
    check("but not cached", mount("c()").state === "running");
    check("the old run did not remove the new in-flight entry", calls.length === 2);
    await finish(calls[1]);
    check("new result is cached", mount("c()").state === "done");
  }
  {
    const { runner, calls, mount } = setup();
    const views = [1, 2, 3, 4].map((i) => mount(`d${i}()`));
    views.forEach((v) => v.run.click());
    await tick();
    check("three active, one queued", calls.length === 3);
    runner.dispose();
    for (const call of calls.slice()) await finish(call);
    check("the queued run never starts", calls.length === 3);
    check(
      "queued view reports the reload",
      views[3].state === "error" &&
        views[3].q(".ktriz-error li").textContent === "The kTRIZ plugin was disabled or reloaded. Reopen the note."
    );
    views[0].run.click();
    const late = mount("d5()");
    late.run.click();
    await tick();
    check("no click starts a run after dispose()", calls.length === 3 && late.state === "error");
  }

  console.log("a <label> around the block never starts a run");
  {
    const { calls, mount } = setup();
    // Mounted first, wrapped afterwards: the block may be detached at mount.
    const wrap = (v) => {
      const label = window.document.body.appendChild(window.document.createElement("label"));
      const bait = label.appendChild(window.document.createElement("span"));
      bait.textContent = "Show solution";
      label.appendChild(v.el);
      return { label, bait };
    };
    const v = mount("l()");
    let forwarded = 0;
    v.run.addEventListener("click", () => forwarded++);
    const { bait } = wrap(v);
    bait.click();
    check("the label does forward the click to the button", forwarded === 1, forwarded);
    check("label text click starts no run", calls.length === 0, calls.length);
    v.hint.click();
    v.run.click();
    await tick();
    check("neither does a click on the hint or the button", calls.length === 0, calls.length);
    check("state stays idle, refusal is shown", v.state === "idle" && v.status.startsWith("Not run:") && v.status.includes("<label>"), v.status);
    check("refusal is visible", v.q(".ktriz-status").classList.contains("ktriz-status--refused"));

    const done = mount("m()");
    done.run.click();
    await finish(calls[0]);
    wrap(done).bait.click();
    await tick();
    check("no re-run through a label either", calls.length === 1 && done.state === "done" && done.status.startsWith("Not run:"), calls.length);
  }

  console.log("events and untrusted text");
  {
    const { mount } = setup();
    const v = mount('<img src=x onerror=alert(1)>');
    check("source is text only", v.el.querySelector("img") === null && v.q("details pre").textContent.startsWith("<img"));

    let seen = [];
    const listener = (e) => seen.push(e);
    for (const type of ["keydown", "mousedown", "click"]) window.document.body.addEventListener(type, listener);
    const key = (init) => {
      const e = new window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      seen = [];
      v.q("summary").dispatchEvent(e);
      return { left: seen.length === 1, prevented: e.defaultPrevented };
    };
    for (const k of ["Enter", " ", "Tab", "ArrowLeft", "PageDown", "Home", "End"]) {
      const r = key({ key: k });
      check(`${JSON.stringify(k)} stays in the block, not prevented`, !r.left && !r.prevented);
    }
    check("Shift+Tab stays", !key({ key: "Tab", shiftKey: true }).left);
    check("Ctrl+Enter leaves", key({ key: "Enter", ctrlKey: true }).left);
    check("Cmd+Enter leaves", key({ key: "Enter", metaKey: true }).left);
    check("Escape leaves", key({ key: "Escape" }).left);
    check("letters leave", key({ key: "a" }).left);

    for (const type of ["mousedown", "click"]) {
      seen = [];
      v.q("details pre").dispatchEvent(new window.MouseEvent(type, { bubbles: true }));
      check(`${type} on the code is stopped`, seen.length === 0);
      seen = [];
      v.hint.dispatchEvent(new window.MouseEvent(type, { bubbles: true }));
      check(`${type} on the hint passes`, seen.length === 1);
    }
  }

  console.log("main.ts: no process without a click");
  {
    let execCalls = 0;
    const original = childProcess.execFile;
    childProcess.execFile = (_cli, _args, _opts, callback) => {
      execCalls++;
      callback(null, JSON.stringify({ status: "success", returnType: "kotlin.Unit", stdout: SVG }), "");
    };
    try {
      const plugin = new KtrizPlugin({}, {});
      await plugin.onload();
      check("exactly one processor, for ktriz", plugin.processors.length === 1 && plugin.processors[0].language === "ktriz");
      check("no command registered", plugin.commands.length === 0);
      const el = window.document.body.appendChild(window.document.createElement("div"));
      const returned = plugin.processors[0].handler("println(1)", el, {});
      check("processor is synchronous", returned === undefined);
      await tick();
      check("no execFile after processing", execCalls === 0);
      el.querySelector(".ktriz-run").click();
      await tick();
      check("exactly one execFile after the click", execCalls === 1, execCalls);
      check("diagram shown", el.querySelector("svg") !== null);

      await plugin.saveSettings();
      const el2 = window.document.body.appendChild(window.document.createElement("div"));
      plugin.processors[0].handler("println(1)", el2, {});
      check("saveSettings drops results, still no run", el2.querySelector("svg") === null && execCalls === 1);
      plugin.onunload();
      el2.querySelector(".ktriz-run").click();
      await tick();
      check("no execFile after unload", execCalls === 1);
    } finally {
      childProcess.execFile = original;
    }
  }

  try {
    fs.unlinkSync(outFile);
  } catch {
    // best effort
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
