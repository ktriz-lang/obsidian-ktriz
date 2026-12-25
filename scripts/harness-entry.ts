// Browser side of scripts/harness.mjs: the real block runner and zoom modal,
// with a `run` the harness settles by hand.
import { KtrizBlockRunner } from "../src/KtrizBlock";
import { KtrizRenderError, type RenderResult } from "../src/KtrizCliRenderer";
import { KtrizZoomModal } from "../main";
// @ts-expect-error plain .mjs helper without types
import { installObsidianDomPolyfills } from "./dom-polyfill.mjs";

installObsidianDomPolyfills(window);

interface Pending {
  resolve(result: RenderResult): void;
  reject(error: unknown): void;
}

const pending: Pending[] = [];

const runner = new KtrizBlockRunner({
  run: () => new Promise<RenderResult>((resolve, reject) => pending.push({ resolve, reject })),
  cliPath: () => "/opt/ktriz/bin/ktriz",
  openZoom: (svg, opener) => new KtrizZoomModal({} as never, svg, opener).open(),
});

Object.assign(window, {
  harness: {
    mount(source: string) {
      const host = document.getElementById("note") as HTMLElement;
      const embed = host.appendChild(document.createElement("div"));
      embed.className = "cm-embed-block";
      runner.mount(source, embed);
    },
    resolve(result: RenderResult) {
      pending.shift()?.resolve(result);
    },
    reject(title: string, lines: string[], code: string) {
      pending.shift()?.reject(new KtrizRenderError(title, lines, code));
    },
  },
});
