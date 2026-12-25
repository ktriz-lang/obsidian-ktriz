import { App, Modal, Plugin } from "obsidian";
import { KtrizSettings, DEFAULT_SETTINGS } from "./src/KtrizSettings";
import { KtrizSettingsTab } from "./src/KtrizSettingsTab";
import { renderViaCli } from "./src/KtrizCliRenderer";
import { KtrizBlockRunner } from "./src/KtrizBlock";
import { prepareZoomClone } from "./src/KtrizDomRenderer";

/**
 * Lightbox modal that displays a ktriz diagram SVG at full width.
 *
 * Opens from a block's "Enlarge" button or a click on the diagram. Obsidian's
 * Modal base class handles Escape-to-close and click-on-backdrop-to-close.
 */
export class KtrizZoomModal extends Modal {
  private readonly svgClone: SVGElement;

  constructor(
    app: App,
    svgEl: SVGElement,
    private readonly opener: HTMLElement
  ) {
    super(app);
    this.svgClone = prepareZoomClone(svgEl);
  }

  onOpen(): void {
    this.modalEl.addClass("ktriz-zoom-modal");
    this.contentEl.addClass("ktriz-zoom-content");
    this.contentEl.addClass("ktriz-scroll");
    this.contentEl.setAttribute("tabindex", "0");
    this.contentEl.setAttribute("role", "group");
    this.contentEl.setAttribute("aria-label", "Enlarged diagram");
    this.contentEl.appendChild(this.svgClone);
    this.contentEl.focus();
  }

  onClose(): void {
    this.contentEl.empty();
    const restore = () => {
      if (this.opener.isConnected) this.opener.focus();
    };
    restore();
    // Obsidian may move focus itself after onClose returns.
    this.opener.ownerDocument.defaultView?.setTimeout(restore, 0);
  }
}

export default class KtrizPlugin extends Plugin {
  settings!: KtrizSettings;
  private runner!: KtrizBlockRunner;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new KtrizSettingsTab(this.app, this));

    this.runner = new KtrizBlockRunner({
      run: renderViaCli,
      cliPath: () => this.settings.cliPath,
      openZoom: (svg, opener) => new KtrizZoomModal(this.app, svg, opener).open(),
    });
    // Deliberately not async: a cached result must be in the DOM when this
    // returns, otherwise it is missing from the PDF export.
    this.registerMarkdownCodeBlockProcessor("ktriz", (source, el) => {
      this.runner.mount(source, el);
    });
  }

  onunload(): void {
    this.runner.dispose();
  }

  async loadSettings(): Promise<void> {
    // `Plugin.loadData()` is declared `Promise<any>` in the Obsidian types;
    // narrowing to `Partial<KtrizSettings> | null` before the
    // `Object.assign` keeps that `any` from leaking into `this.settings`.
    const persisted = (await this.loadData()) as Partial<KtrizSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, persisted ?? {});
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    // The user may have just pointed cliPath at a different/newer CLI —
    // stale cached results from the old one must not linger.
    this.runner.clear();
  }
}
