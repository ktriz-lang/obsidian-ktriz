/**
 * Make characters that could hide or reorder code visible, for the source
 * view a user reads before running it. Covers control, format, surrogate and
 * line/paragraph separator characters, everything Unicode marks as ignorable
 * by default (Hangul fillers, variation selectors, tag characters) and the
 * blank braille pattern. Tab and LF stay, CRLF is shown as LF.
 *
 * Display only: the CLI always receives the unmodified source.
 */
const HIDDEN_RE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;

export function revealControlChars(s: string): string {
  return s.replace(/\r\n/g, "\n").replace(HIDDEN_RE, (ch) => {
    if (ch === "\t" || ch === "\n") return ch;
    const hex = (ch.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, "0");
    return `‹U+${hex}›`;
  });
}
