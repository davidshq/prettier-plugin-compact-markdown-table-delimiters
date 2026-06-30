# Development

## Running tests

```sh
npm test
```

Tests live in `test/index.test.js` and use Node's built-in test runner (`node --test`).

## Full-document regression snapshot

`prettier.format produces stable output for example.md` formats the repo's `example.md` (719 lines, many tables) through the full Prettier pipeline and compares the result to a checked-in fixture:

- Input: `example.md`
- Expected output: `test/fixtures/example.formatted.md`
- Options: `parser: "markdown-compact-table-delimiters"`, `printWidth: 120`

Regenerate the snapshot after intentional changes to formatting behavior:

```sh
node -e "
import prettier from 'prettier';
import fs from 'fs';
import plugin from './index.js';
const input = fs.readFileSync('example.md', 'utf8');
const output = await prettier.format(input, {
  parser: 'markdown-compact-table-delimiters',
  plugins: [plugin],
  printWidth: 120,
});
fs.writeFileSync('test/fixtures/example.formatted.md', output);
"
```

Then run `npm test` to confirm the fixture matches.

## Test coverage notes

Several tests document **current behavior**, including known limitations:

- **Hybrid layout:** when some rows exceed `printWidth`, leading columns keep natural width; a column that no longer fits stretches to the longest single-line row that still fits within `printWidth` (never below its header label); header and delimiter share those widths and stay on one line; long data cells stay on one line and may extend past the delimiter row.
- CRLF input is normalized to LF by the compaction function; use Prettier's `endOfLine` option for final CRLF output.
- Carriage-return-only (`\r`) files are left unchanged because multi-row table detection never runs on a single logical line.
- Ragged tables (mismatched column counts) produce misaligned pipes rather than padding missing cells.
- Tables indented with four spaces are rewritten with a three-space indent.

These tests lock in today's contract and will catch regressions if behavior is hardened later.

## Don't try to align the closing pipe of overflow rows

Overflow rows (content longer than `printWidth`) end at their natural content. Their closing `|` does **not** line up with the shorter rows' closing `|`, and that is intentional — it cannot be fixed by padding. This was investigated and reverted; please don't reattempt it.

Why it is not solvable in a text editor:

- **A table cell cannot contain a line break.** A literal newline inside a cell ends the table, so the plugin cannot choose where a long row "breaks" — only the editor's soft-wrap can, and we don't control that.
- **Editors wrap at word boundaries near the viewport edge, not at an exact character column.** So the wrapped continuation starts at a different column on every row, and no amount of trailing-space padding makes the closing `|` land at a consistent screen column. (VSCode/Cursor `wordWrapColumn` still breaks at word boundaries — see [microsoft/vscode#148738](https://github.com/microsoft/vscode/issues/148738). The only exact-column wrapper, the [Rewrap extension](https://marketplace.visualstudio.com/items?itemName=stkb.rewrap), inserts real newlines, which are illegal inside a table cell.)
- **`.editorconfig` cannot help.** Its `max_line_length` is at most a ruler hint; it does not enable word wrap or set a wrap column, and most editors ignore it for wrapping.
- **Source whitespace in tables is cosmetic.** Renderers trim it, so padding has no effect on the rendered table — it only ever mattered for the editor view, which (per above) it can't control.

The established convention is the same one we use: stop aligning once a row exceeds `printWidth`. Prettier itself drops alignment past `printWidth` rather than trying to keep long rows aligned ([prettier#5701](https://github.com/prettier/prettier/pull/5701), [prettier#4195](https://github.com/prettier/prettier/issues/4195), [prettier#12074](https://github.com/prettier/prettier/issues/12074)). The only supported way to get a real multi-line cell is a renderer-level [`<br>` tag](https://alvinalexander.com/text/how-put-multiple-lines-markdown-table-cell-multiline-table/), which changes the rendered content and is out of scope for this plugin.
