/**
 * The DOM and state of one rendered ```ktriz block.
 *
 * A ktriz block is an arbitrary Kotlin script with no sandbox, so it only ever
 * runs on an explicit click: `mount` shows the source and a button, and never
 * starts a process. The only path to `deps.run` is the button's click handler.
 */
import { KtrizRenderError, isKtrizRenderError, type RenderResult } from "./KtrizCliRenderer";
import {
  RenderCache,
  RenderSlotLimiter,
  cacheKey,
  injectAndCache,
  injectResult,
  renderErrorInto,
} from "./KtrizDomRenderer";
import { revealControlChars } from "./revealControlChars";

export interface KtrizBlockDeps {
  run(source: string, cliPath: string): Promise<RenderResult>;
  cliPath(): string;
  openZoom(svg: SVGElement, opener: HTMLElement): void;
}

interface Inflight {
  promise: Promise<RenderResult>;
  /** Value of the runner's generation when the run was started. */
  generation: number;
}

type BlockState = "idle" | "running" | "done" | "error";

interface View {
  block: HTMLElement;
  hint: HTMLElement;
  run: HTMLElement;
  enlarge: HTMLElement;
  status: HTMLElement;
  details: HTMLDetailsElement;
  /** Replaced as a whole after every run. */
  result: HTMLElement;
  state: BlockState;
  succeeded: boolean;
  observer: ResizeObserver | null;
}

const HINT =
  "Rendering runs the Kotlin code below on your computer, with your user rights and without a sandbox.";

const LABEL_REFUSAL =
  "Not run: this block is inside a <label> element of the note, so a click elsewhere can press the button. Remove the <label> to run it.";

/** Keys that must reach the block's controls instead of the surrounding editor. */
const BLOCK_KEYS = new Set([
  "Tab",
  "Enter",
  " ",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/** Where a mouse event must not reach Live Preview (which would open the source). */
const OWN_POINTER_TARGETS = ".ktriz-bar, .ktriz-source, .ktriz-scroll, .ktriz-diagram-svg";

function disposedError(): KtrizRenderError {
  return new KtrizRenderError("Rendering not started", [
    "The kTRIZ plugin was disabled or reloaded. Reopen the note.",
  ]);
}

export class KtrizBlockRunner {
  private readonly cache = new RenderCache(64);
  private readonly limiter = new RenderSlotLimiter(3);
  private readonly inflight = new Map<string, Inflight>();
  private generation = 0;
  private disposed = false;
  private nextId = 1;

  constructor(private readonly deps: KtrizBlockDeps) {}

  /** Build the block in `el`. Fully synchronous (PDF export), never starts a run. */
  mount(source: string, el: HTMLElement): void {
    // Not passing `source.trim()` on: the CLI reports 1-based line/column
    // numbers relative to the unmodified source.
    if (source.trim().length === 0) return;
    const key = cacheKey(source) ?? source;
    const view = this.build(source, el, key);

    const running = this.inflight.get(key);
    if (running) {
      this.follow(view, key, running);
      return;
    }
    const cached = this.cache.get(key);
    if (cached !== undefined) this.show(view, cached, null, true);
  }

  /** Forget all results, e.g. after the CLI path changed. Cheap and repeatable. */
  clear(): void {
    this.cache.clear();
    this.inflight.clear();
    this.generation++;
  }

  /** Plugin unload: no queued run and no later click may start a process. */
  dispose(): void {
    this.clear();
    this.disposed = true;
  }

  private build(source: string, el: HTMLElement, key: string): View {
    const block = el.createDiv({ cls: ["ktriz-block", "ktriz-block--empty"] });
    block.setAttribute("data-state", "idle");

    const hint = block.createEl("p", { cls: "ktriz-hint" });
    // The hint is the only element with an id: note HTML could otherwise
    // point a <label for="…"> at a button and disguise the click.
    hint.id = `ktriz-hint-${this.nextId++}`;
    block.createEl("p", {
      cls: "ktriz-print-note",
      text: "Diagram not rendered. Render it in Obsidian before exporting.",
    });

    const bar = block.createDiv({ cls: "ktriz-bar" });
    const run = bar.createEl("button", { cls: "ktriz-run", text: "Render diagram" });
    run.setAttribute("type", "button");
    run.setAttribute("aria-describedby", hint.id);
    const enlarge = bar.createEl("button", { cls: "ktriz-enlarge", text: "Enlarge" });
    enlarge.setAttribute("type", "button");
    enlarge.hidden = true;

    const status = block.createEl("p", { cls: "ktriz-status" });
    status.setAttribute("role", "status");

    const details = block.createEl("details", { cls: "ktriz-source" });
    details.open = true;
    const lineCount = source.replace(/\r?\n$/, "").split("\n").length;
    details.createEl("summary", { text: `Code (${lineCount} ${lineCount === 1 ? "line" : "lines"})` });
    const pre = details.createEl("pre", { cls: "ktriz-scroll", text: revealControlChars(source) });
    pre.setAttribute("tabindex", "0");
    pre.setAttribute("role", "group");
    pre.setAttribute("aria-label", "ktriz code");

    const result = block.createDiv({ cls: "ktriz-result" });

    const view: View = {
      block,
      hint,
      run,
      enlarge,
      status,
      details,
      result,
      state: "idle",
      succeeded: false,
      observer: null,
    };
    this.updateHint(view);

    run.addEventListener("click", () => this.onRunClick(view, source, key));
    enlarge.addEventListener("click", () => {
      const svg = view.result.querySelector<SVGElement>("svg.ktriz-diagram-svg");
      if (svg) this.deps.openZoom(svg, view.enlarge);
    });

    // No instanceof/global document: popout windows have their own realm.
    const keepPointer = (event: Event) => {
      const target = event.target as Element | null;
      if (target && typeof target.closest === "function" && target.closest(OWN_POINTER_TARGETS)) {
        event.stopPropagation();
      }
    };
    block.addEventListener("mousedown", keepPointer);
    block.addEventListener("click", keepPointer);
    block.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // No preventDefault: button activation and scrolling must keep working.
      if (BLOCK_KEYS.has(event.key)) event.stopPropagation();
    });

    return view;
  }

  private updateHint(view: View): void {
    const cliPath = this.deps.cliPath();
    const text = cliPath === "ktriz" ? HINT : `${HINT} CLI: ${revealControlChars(cliPath)}`;
    if (view.hint.textContent !== text) view.hint.textContent = text;
  }

  private onRunClick(view: View, source: string, key: string): void {
    if (view.state === "running") return;
    // A <label> around the block forwards clicks on its own text to the button,
    // and that click is trusted. Checked here: `mount` may run on a detached el.
    const inLabel = view.run.closest("label") !== null;
    // The status line is otherwise for screen readers only.
    view.status.classList.toggle("ktriz-status--refused", inLabel);
    if (inLabel) {
      view.status.textContent = LABEL_REFUSAL;
      return;
    }
    const rerun = view.state !== "idle";
    this.updateHint(view);

    let entry = this.inflight.get(key);
    if (!entry) {
      if (rerun) {
        this.cache.delete(key);
      } else {
        const cached = this.cache.get(key);
        if (cached !== undefined) {
          this.show(view, cached, null, false);
          return;
        }
      }
      entry = this.start(source, key);
    }
    this.follow(view, key, entry);
  }

  private start(source: string, key: string): Inflight {
    const cliPath = this.deps.cliPath();
    const promise = this.disposed
      ? Promise.reject<RenderResult>(disposedError())
      : this.limiter.run(() => {
          // Checked inside the slot: a run queued before unload must not start.
          if (this.disposed) throw disposedError();
          return this.deps.run(source, cliPath);
        });
    const entry: Inflight = { promise, generation: this.generation };
    this.inflight.set(key, entry);
    const cleanUp = () => {
      if (this.inflight.get(key) === entry) this.inflight.delete(key);
    };
    promise.then(cleanUp, cleanUp);
    return entry;
  }

  /** Put `view` into the running state and show the outcome of `entry`. */
  private follow(view: View, key: string, entry: Inflight): void {
    if (view.state !== "idle") {
      view.hint.hidden = true;
      view.result.setAttribute("aria-busy", "true");
    }
    this.setState(view, "running");
    view.run.textContent = "Running…";
    view.run.setAttribute("aria-disabled", "true");
    view.status.textContent = "Running script…";

    entry.promise.then(
      (result) => this.show(view, result, entry.generation === this.generation ? key : null, false),
      (error) => this.showError(view, error)
    );
  }

  /** `cacheAs` is the key to cache the result under, or `null` not to cache. */
  private show(view: View, result: RenderResult, cacheAs: string | null, fromCache: boolean): void {
    const fresh = view.block.ownerDocument.createElement("div");
    fresh.className = "ktriz-result";
    try {
      if (cacheAs === null) injectResult(result, fresh);
      else injectAndCache(result, fresh, this.cache, cacheAs);
    } catch (err) {
      // `fresh` is dropped, so no half-injected remainder is shown.
      this.showError(view, err);
      return;
    }
    const svg = result.kind === "svg" ? fresh.querySelector<SVGElement>("svg") : null;
    svg?.addEventListener("click", () => this.deps.openZoom(svg, view.enlarge));

    const focused = this.replaceResult(view, fresh, "done", svg !== null);
    if (!view.succeeded) {
      view.succeeded = true;
      if (!focused || !view.details.contains(focused)) view.details.open = false;
    }
    view.status.textContent = fromCache
      ? ""
      : result.kind === "svg"
        ? "Diagram rendered."
        : "Text output shown.";
    if (svg) this.watchOverflow(view);
  }

  private showError(view: View, error: unknown): void {
    const fresh = view.block.ownerDocument.createElement("div");
    fresh.className = "ktriz-result";
    renderErrorInto(fresh.createDiv(), error);
    this.replaceResult(view, fresh, "error", false);
    const title = isKtrizRenderError(error) ? error.title : "ktriz render error";
    view.status.textContent = `Rendering failed: ${title}`;
  }

  /** Swap in the new result; returns the element that had focus beforehand. */
  private replaceResult(
    view: View,
    fresh: HTMLElement,
    state: "done" | "error",
    canEnlarge: boolean
  ): Element | null {
    // Read the document now: the block may have moved to a popout since mount.
    const focused = view.block.ownerDocument.activeElement;
    const focusLost =
      focused !== null && (view.result.contains(focused) || (focused === view.enlarge && !canEnlarge));

    view.observer?.disconnect();
    view.observer = null;
    view.result.replaceWith(fresh);
    view.result = fresh;

    this.setState(view, state);
    view.block.classList.remove("ktriz-block--empty");
    view.hint.hidden = true;
    view.enlarge.hidden = !canEnlarge;
    view.run.textContent = "Re-run";
    view.run.removeAttribute("aria-disabled");
    if (focusLost) view.run.focus({ preventScroll: true });
    return focused;
  }

  private setState(view: View, state: BlockState): void {
    view.state = state;
    view.block.setAttribute("data-state", state);
  }

  /** Make the diagram area keyboard-scrollable only while it actually overflows. */
  private watchOverflow(view: View): void {
    const Observer = (view.block.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
    const diagram = view.result.querySelector<HTMLElement>(".ktriz-diagram");
    if (!Observer || !diagram) return;
    view.observer = new Observer(() => {
      if (diagram.scrollWidth > diagram.clientWidth + 1) {
        diagram.classList.add("ktriz-scroll");
        diagram.setAttribute("tabindex", "0");
        diagram.setAttribute("role", "group");
        diagram.setAttribute("aria-label", "Diagram, scrollable");
      } else if (diagram.ownerDocument.activeElement !== diagram) {
        diagram.classList.remove("ktriz-scroll");
        diagram.removeAttribute("tabindex");
        diagram.removeAttribute("role");
        diagram.removeAttribute("aria-label");
      }
    });
    view.observer.observe(diagram);
    const svg = diagram.querySelector("svg");
    if (svg) view.observer.observe(svg);
  }
}
