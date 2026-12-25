// Entry point bundled by scripts/verify-block.mjs: the real block runner and
// the real plugin (main.ts), not reimplementations.
export { KtrizBlockRunner } from "../src/KtrizBlock";
export { KtrizRenderError } from "../src/KtrizCliRenderer";
export { default as KtrizPlugin, KtrizZoomModal } from "../main";
