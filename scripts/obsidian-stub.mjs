// Minimal stand-in for the "obsidian" module, used only so that
// scripts/verify-cli.mjs can bundle and run the real src/KtrizCliRenderer.ts
// production code outside of the Obsidian app (which is not available in
// CI or in this build-verification step). Only the exports actually
// imported by src/KtrizCliRenderer.ts and main.ts need to exist here.

export const Platform = {
  isDesktopApp: true,
};

// With a DOM (verify:block, harness) the modal gets real elements and runs
// onOpen/onClose; without one (verify:cli) it stays an inert placeholder.
export class Modal {
  constructor(app) {
    this.app = app;
    if (typeof document !== "undefined") {
      this.modalEl = document.createElement("div");
      this.modalEl.className = "modal";
      this.contentEl = document.createElement("div");
      this.contentEl.className = "modal-content";
      this.modalEl.appendChild(this.contentEl);
    } else {
      this.modalEl = { addClass() {} };
      this.contentEl = {
        addClass() {},
        appendChild() {},
        empty() {},
      };
    }
  }
  open() {
    if (typeof document === "undefined") return;
    document.body.appendChild(this.modalEl);
    this.onOpen?.();
  }
  close() {
    if (typeof document === "undefined") return;
    this.onClose?.();
    this.modalEl.remove();
  }
}

export class Plugin {
  constructor(app, manifest) {
    this.app = app;
    this.manifest = manifest;
    this.processors = [];
    this.commands = [];
  }
  addSettingTab() {}
  addCommand(command) {
    this.commands.push(command);
  }
  registerMarkdownCodeBlockProcessor(language, handler) {
    this.processors.push({ language, handler });
  }
  loadData() {
    return Promise.resolve(null);
  }
  saveData() {
    return Promise.resolve();
  }
}

export class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = {
      empty() {},
      createEl() {
        return { createEl() {} };
      },
    };
  }
}

export class Setting {
  constructor(_containerEl) {}
  setName() {
    return this;
  }
  setDesc() {
    return this;
  }
  addText(cb) {
    cb({
      setPlaceholder: () => ({ setValue: () => ({ onChange: () => {} }) }),
    });
    return this;
  }
}
