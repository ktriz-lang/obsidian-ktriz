# Changelog

All notable changes to this plugin are listed here. Release tags carry no `v` prefix.

## Unreleased

### Changed

- README examples use the kTRIZ 0.5.0 DSL (`suField(…)` with named
  arguments); blocks written that way need kTRIZ CLI 0.5.0 or newer.
- **Breaking: blocks no longer run when a note is opened.** A block shows its
  code and a **Render diagram** button; **Re-run** runs it again. Results are
  kept for the current session only.
- A block inside a `<label>` element of the note does not run, because a click
  on the label's text would press the button.
- Diagrams are no longer enlarged beyond their natural width inline. Wide ones
  shrink to 75 % and then scroll. **Enlarge** or a click on the diagram opens it
  at no less than its natural width.
- The loading spinner is gone; a running block says "Running…".

### Added

- Plain script output is shown as text instead of a "No SVG" error.
- The value of a script's last expression is shown as text when nothing was
  printed (needs a kTRIZ CLI that reports `returnValue`).
- Notices when the kTRIZ CLI truncated output, a return value or a message.
- Invisible and bidirectional control characters are made visible in the code
  view.
- Keyboard-scrollable code, text and diagram areas, a visible focus ring, status
  messages for screen readers, and print styles for PDF export.

## 0.1.0

### Added

- Render `ktriz` code blocks (function models and Su-Field diagrams) as inline
  SVG through the ktriz CLI, with a zoom window, a render cache, at most three
  concurrent renders and a CLI path setting.
