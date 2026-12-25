// Entry point bundled by scripts/verify-cli.mjs so that the verification
// script exercises the real production code in src/KtrizCliRenderer.ts —
// not a reimplementation of it.
export {
  renderViaCli,
  extractSvg,
  classifyOutput,
  sanitizeTextOutput,
  TEXT_OUTPUT_MAX_CHARS,
  parseCliJson,
  toRenderError,
  isKtrizRenderError,
} from "../src/KtrizCliRenderer";
