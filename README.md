# obsidian-ktriz

Render [kTRIZ](https://ktriz.dev) function models and Su-Field diagrams as
inline SVG in your Obsidian notes.

Source: [ktriz-lang/kTRIZ](https://github.com/ktriz-lang/kTRIZ). Sibling
project to [obsidian-kuml](https://github.com/kuml-dev/obsidian-kuml), which
does the same for [kUML](https://kuml.dev) diagrams.

> [!warning] No sandbox
> `ktriz` code blocks are arbitrary Kotlin scripts. They run with your full
> user privileges — there is no sandbox. A block runs only when you press
> **Render diagram** or **Re-run**; opening, scrolling or exporting a note
> starts nothing. Read the code before you run it, the same way you would a
> `build.gradle.kts` you didn't write yourself. This matches the kTRIZ CLI's
> own warning: *"A `*.ktriz.kts` script is arbitrary Kotlin and runs with the
> full rights of the invoking user. There is no sandbox."*
>
> A vault you did not set up yourself can bring its own CLI path (stored in the
> plugin's `data.json`), and that program is what a click runs. A path other
> than `ktriz` is shown above the button before the first run; check it.
>
> HTML in a note can style, cover or hide parts of a block, including the
> button, so that a click looks like something else. The plugin cannot fully
> prevent this: keep treating notes you did not write with caution. A block
> inside a `<label>` element does not run at all.

## Example

````markdown
```ktriz
val fm = functionModel {
    val engine = component("Engine")
    val coolant = component("Coolant")
    useful(from = coolant, to = engine, verb = "cools")
}
println(fm.renderSvg())
```
````

No `import` lines are needed — `functionModel { }`, `suField(…)` and
`.renderSvg()` are in scope by default. To get a diagram, *print* the SVG with
`println(…)`. A value that is only returned by the last expression is shown as
text (see Troubleshooting below).

A Su-Field diagram works the same way:

````markdown
```ktriz
val sf = suField(
    s1 = "Workpiece",
    s2 = "Tool",
    field = FieldType.MECHANICAL,
    quality = ActionQuality.INSUFFICIENT,
)
println(sf.renderSvg())
```
````

## Using a block

- A block first shows its code and a **Render diagram** button. **Re-run**
  runs it again; the old result stays until the new one is there.
- Results are kept for the current session only (in memory). After a restart, a
  plugin reload, a settings change or an edit to the code, press the button
  again.
- A diagram is never shown wider than it was drawn. A wide one shrinks to 75 %
  of its width (at most 2000 px minimum width), then scrolls.
- **Enlarge** (or a click on the diagram) opens it in a window at no less than
  its natural width; small diagrams grow. Escape or a click outside closes it.
- Keyboard: use Reading view. In Live Preview, Tab belongs to the editor, so
  the buttons may not be reachable.
- Invisible and reordering characters in the code are shown as `‹U+XXXX›` in the
  code view. The CLI receives the code unchanged.
- PDF export contains a result only for blocks you have run in this session.

## Installation

- **Community Plugin Store**: search for "kTRIZ Diagrams" once the plugin is
  listed there.
- **BRAT**: add `ktriz-lang/obsidian-ktriz` in the
  [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
- **Manual**: download `main.js`, `manifest.json` and `styles.css` from a
  [release](https://github.com/ktriz-lang/obsidian-ktriz/releases) and place
  them in `<vault>/.obsidian/plugins/ktriz/` — the folder name must match the
  manifest `id` (`ktriz`), not the repository name.

## Requirements

The [kTRIZ CLI](https://github.com/ktriz-lang/kTRIZ) must be installed and
either on your `PATH`, or pointed at by an absolute path in the plugin
settings. The examples above need kTRIZ CLI 0.5.0 or newer (0.5.0 changed the
DSL; see the migration notes in the
[kTRIZ changelog](https://github.com/ktriz-lang/kTRIZ/blob/v0.5.0/CHANGELOG.adoc)).

Download `ktriz-0.5.0.zip` from the
[v0.5.0 release](https://github.com/ktriz-lang/kTRIZ/releases/tag/v0.5.0) and
unzip it. It needs JDK 21 or newer. The binary is `ktriz-0.5.0/bin/ktriz`.

For a development build instead:

```bash
cd /path/to/kTRIZ
./gradlew :ktriz-cli:installDist
```

produces a binary at `ktriz-cli/build/install/ktriz/bin/ktriz`. For the plugin
setting, use its absolute path, e.g.
`/path/to/kTRIZ/ktriz-cli/build/install/ktriz/bin/ktriz`.

## Development

`npm test` runs the type check and the pure, DOM and block checks
(`verify:block` proves that nothing runs without a click). `npm run verify:cli`
needs a built kTRIZ CLI (`KTRIZ_CLI=…`). `npm run harness` renders the block in
a local Chromium, takes screenshots and measures contrast, target sizes, focus
rings, widths and keyboard scrolling; it is not part of `npm test`.

## Settings

| Setting | Default | Description |
|---|---|---|
| CLI path | `ktriz` | Path to the `ktriz` binary. Use `ktriz` if it's on your `PATH`, or an absolute path. |

## Troubleshooting

- **`ktriz CLI not found` / `spawn ktriz ENOENT`** — the CLI isn't on your
  `PATH`. Set an absolute path in the plugin settings.
- **Text instead of a diagram** — if the script prints plain text (no `<svg`),
  the block shows it in a monospace box labelled "Text output". If it prints
  nothing but its last expression has a value, that value is shown, labelled
  "Return value (not printed)", even if it is SVG source. Text is shown
  literally, control characters are made visible, and anything beyond 64 KiB is
  cut with a notice. To get a diagram, print the SVG:
  `println(fm.renderSvg())`.
- **`No output from the script`** — the script printed nothing and returned no
  value to show. Older kTRIZ CLIs do not report return values at all, so with
  them `fm.renderSvg()` without `println(…)` ends up here.
- **`Incomplete SVG in the script output`** — the script printed an `<svg`
  without a matching `</svg>`, or the CLI truncated a very long output before
  the end (the message says which).
- **`Script failed to compile`** — `line:column` in the message counts from
  the first line of the code block itself, the same numbering your editor
  would show if the block were a standalone `.ktriz.kts` file.
- **`Multiple diagrams in one script`** — a `ktriz` block renders exactly one
  diagram. If you want to compare two models (e.g. a before/after
  function model), put each `println(…renderSvg())` in its own ```ktriz
  block rather than printing both from the same script.
- A run takes roughly 2–3.5 seconds (JVM startup). An identical block that was
  already run in this session shows its result at once.
- At most 3 runs are active at a time; further clicks queue and wait for a free
  slot rather than spawning unbounded JVM processes. A run that is already
  active is not stopped when the plugin is disabled (the timeout is 60 s).

## Not included (on purpose)

- **No editor syntax highlighting.** Kotlin needs a real grammar, not a
  hand-rolled tokenizer — a later wave, if it happens.
- **No pan/drag or download button** in the zoom window.
- **No automatic running.** Every run takes a click.
- **No server mode.** The kTRIZ CLI has no `serve` command; every render
  shells out to `ktriz run`.
- **Mobile is not supported** (`isDesktopOnly: true`) — there is no Node.js
  process access to spawn the CLI from Obsidian's mobile app.

## Backlog

- Show a returned SVG string as a diagram, so `println(…)` is no longer
  required.
- A device-local CLI path, and optional per-note trust.
- A command that renders the block in Live Preview.
- Kotlin syntax highlighting in the editor via a real grammar.

## License

Apache License, Version 2.0. See [LICENSE](LICENSE).
