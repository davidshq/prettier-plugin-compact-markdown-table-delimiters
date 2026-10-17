# Table formatting rules

These rules describe how **prettier-plugin-compact-markdown-table-delimiters** formats Markdown tables today.

The plugin does not replace Prettier's Markdown formatter. It runs Prettier normally, then post-processes table rows in the rendered text.

---

## 1. Pipeline

1. Prettier formats the document using its built-in Markdown (or MDX) parser and printer.
2. At the document root only, the plugin renders that output to text.
3. The plugin scans the text line by line and reformats detected table blocks.
4. Everything outside table blocks is left as Prettier produced it.

---

## 2. What counts as a table

1. A **table block** is one or more consecutive lines that look like table rows.
2. A line is a table row when, after up to 3 leading spaces of indent, its trimmed content contains a `|` character.
3. A block is reformatted only if:
   - every line in the block parses as a table row, and
   - the block passes **table structure checks** (see below).
4. Blocks that fail those checks are copied through unchanged.

**Table structure checks:**

1. A single-row block is reformatted only when that row is a delimiter row.
2. Multi-row blocks require the **first delimiter row at line index 1** (header row, then delimiter row), matching GFM table syntax.
3. The header and delimiter rows must have the same number of cells.
4. This rejects consecutive pipe-containing prose lines followed by an orphaned delimiter row.

---

## 3. What is skipped

1. **Code fences** — table-like lines inside fenced code blocks (` ``` ` or `~~~`) are not reformatted. Fence tracking follows CommonMark closing rules.
2. **Non-table lines** — prose, lists, headings, and other content are untouched.
3. **Nested parsing** — post-processing runs only on the root document, not on nested parser output.

---

## 4. Row syntax on output

Every formatted table row uses this shape:

```text
{indent}| {cell} | {cell} | ... |{trailing whitespace}
```

1. A leading `|` is always emitted.
2. Cells are separated by `|` (space, pipe, space).
3. A trailing `|` is always emitted before any original trailing whitespace on the line.
4. Original trailing whitespace on each line is preserved.

---

## 5. Layout modes

Each table block uses one of three layouts. The plugin picks the first that applies:

### 5.1 Full aligned layout

Used when **every row** (header, data, and delimiter) fits within `printWidth` after padding all columns to their maximum content width.

1. Each column width = the longest cell content in that column (across all non-delimiter rows).
2. Shorter cells are padded to that width.
3. Delimiter hyphens match those column widths (minimum 3 hyphens per cell; see rule 8).
4. Pipe columns line up on every row.

### 5.2 Hybrid layout

Used when full alignment would exceed `printWidth`, but a **layout delimiter row** (see rule 6) still fits.

1. **Leading columns** keep their natural width — pipes align across header, delimiter, and data rows for those columns.
2. **Trailing columns** that would push the header or delimiter past `printWidth` are **stretched to the longest single-line row that still fits** within `printWidth` — i.e. the widest cell in that column whose row does not overflow — never narrower than the header label.
3. Header and delimiter rows always fit on a **single line** within `printWidth`, and the header pads to the same layout widths as the delimiter (their pipes line up).
4. Data cells longer than the layout width for their column stay on one line and extend past the delimiter row; they are not wrapped or truncated.
5. All other data cells are padded to their layout width, so every row whose cells fit shares the same column boundaries even when another row in the same column runs long.

### 5.3 Compact layout

Used for every table when the `tableLayout` option is `"compact"`. In the default `"aligned"` mode it is used only when even the layout delimiter row (minimum `---` per cell at layout widths) exceeds `printWidth`.

1. Delimiter cells shrink to the GFM minimum: `---` (with alignment colons preserved).
2. No cell padding is added.
3. Pipe columns do not line up across rows.

---

## 6. How column widths are chosen

### Natural column widths

For each column, the **natural width** is the longest cell content in that column among all non-delimiter rows (including the header row).

Every column also has a **minimum width** equal to its delimiter's rendered size — `3` hyphens plus any alignment colons (`---` → 3, `:---`/`---:` → 4, `:---:` → 5). All layout widths are floored to this minimum in every mode, so a narrow column's content cells never pad smaller than its own delimiter cell (which would misalign the pipes).

### Full aligned mode

Layout width for each column = natural width. This mode is used only when padding every row to natural widths keeps **every row** within `printWidth`.

### Hybrid mode — left-to-right layout widths

When natural widths would make the header or delimiter row exceed `printWidth`, layout widths are assigned **left to right**. For each column, the budget still available is `printWidth` minus the columns already assigned, minus the **header-label width** reserved for every column still to its right (so their headers are guaranteed to fit):

1. **Column fits at natural width** — if the column's natural width (longest cell, including the header) is within the available budget, it uses that natural width; pipes align for every cell.
2. **Column does not fit** — it is **stretched to the widest cell whose row still fits** within `printWidth` (the longest single-line row), but never below its header label. Cells longer than that stay on one line and overflow.
3. Because every column reserves at least the header-label width of the columns to its right, the **header and delimiter rows always fit** within `printWidth` and never split across lines.
4. Delimiter hyphens match layout widths; the header pads to the same widths, so header and delimiter pipes line up.
5. **Data rows** — every cell pads to its layout width. Only a cell whose own content is longer than its layout width stays unpadded; it remains on one line and may extend past the header/delimiter, without disturbing the alignment of the other cells in the row.

### Header row padding

The header row pads each cell to its column's layout width (the same widths the delimiter uses), so the header and delimiter pipes always line up. A header cell longer than its layout width can only occur in compact mode (rule 5.3).

### Single-line rule for header and delimiter

1. The plugin never wraps a table row onto multiple lines.
2. Header and delimiter rows are always kept within `printWidth`: each column reserves the header-label width of the columns to its right, and any column that cannot fit its natural width is capped at the longest cell that still fits on one line.
3. Only data cells longer than their layout width overflow past the delimiter; the header and delimiter themselves never do.

---

## 7. Cell padding

1. Padding is applied only when a cell's content is **shorter** than the layout column width.
2. Padding never truncates or wraps content; long cells stay on one line.
3. In hybrid mode, every cell is padded to its layout width so pipes line up column by column on every row.
4. A cell is left unpadded **only** when its own content is longer than its layout width. That cell stays on one line and pushes the following pipes to the right; its overflow never suppresses padding on the other cells in the same row, so the leading columns stay aligned even when a later cell runs long.
5. Default padding alignment is **left** (spaces after content).
6. **Right** alignment (`---:`) adds spaces before content.
7. **Center** alignment (`:---:`) splits spaces evenly before and after content.

---

## 8. Delimiter rows

1. A delimiter row is a row whose every cell matches `:?-{3,}:?` (GFM table separator syntax).
2. Minimum hyphen count per delimiter cell is **3**.
3. In full aligned and hybrid modes, hyphen count = `max(3, columnWidth − colonCount)`, where `colonCount` is 0, 1, or 2 for alignment markers.
4. In compact mode, every delimiter cell uses exactly 3 hyphens (plus any `:` alignment markers).
5. Alignment markers are preserved:
   - `:---` → left
   - `---:` → right
   - `:---:` → center
6. If no delimiter row exists but the block is still treated as a table, alignments default to left.

---

## 9. `printWidth`

1. The plugin uses Prettier's `printWidth` option (default **80** when not set).
2. Row length is measured as the full rendered line: indent + `| cell | cell | ... |` + trailing whitespace.
3. `printWidth` is a **hard limit for header and delimiter rows** — those rows are never wider than `printWidth`.
4. `printWidth` drives left-to-right layout-width assignment in hybrid mode (rule 6): leading columns keep natural width until the budget runs out; a column that no longer fits is stretched to the longest single-line row that still fits (never below its header label).
5. Data rows may exceed `printWidth` when a cell's natural content is longer than the layout width for that column; those rows stay on one line.

---

## 10. Indentation

1. Table rows may have 0–3 leading spaces of indent; only those spaces are treated as indent.
2. A table indented with **4 or more spaces** is still detected, but only the first 3 spaces become `indent`; the rest is absorbed into row content.
3. Output rewrites such tables with a **3-space** indent (known limitation).

---

## 11. Ragged tables

1. Rows with fewer cells than the widest row in the block are **not** padded with empty cells.
2. Missing cells are not invented; pipe columns on short rows may not line up with other rows.

---

## 12. Delimiter-only rows

A block consisting of a single delimiter-like row (no header or data) is compacted to minimum `---` delimiters per cell.

---

## 13. Line endings

1. Input is split on `\n`; a trailing `\r` on each line (CRLF input) is stripped before processing.
2. The compaction function always joins output with `\n`.
3. When formatting through Prettier, use the `endOfLine` option (`lf`, `crlf`, or `auto`) for final line endings — the plugin returns LF internally so Prettier does not double-convert CRLF.
4. **Carriage-return-only** files (`\r` with no `\n`): the file is treated as a single line, so multi-row table detection does not run and tables are left unchanged.

---

## 14. What the plugin does not do

1. It does not wrap table row text onto multiple lines — not for headers, delimiters, or data cells.
2. It does not split tables or merge rows.
3. It does not fix invalid Markdown table structure.
4. It does not add or remove columns to fix ragged rows.
5. It does not reformat tables inside code fences.
6. It does not change non-table Markdown beyond what Prettier already does.
7. It does not truncate cell content to fit layout widths; truncation is not used to keep data rows within `printWidth`.

---

## 15. Quick reference: mode selection

| Condition                                                                          | Layout       |
| ---------------------------------------------------------------------------------- | ------------ |
| Every row fits at natural (max-content) column widths                              | Full aligned |
| Natural widths exceed `printWidth`, but a left-to-right layout delimiter row fits  | Hybrid       |
| Even minimum layout delimiter row exceeds `printWidth`                             | Compact      |

### Example (hybrid)

`printWidth: 120`. Row 5 has a long `Area` cell and an even longer `Screenshot prefix` cell:

```text
| 5  | Task workspace is just a name for how we party so har | `05b`–`05d` (breadcrumbs, list, kanban); §5a bulk select (text-only) and this is how we do it |
```

The `Area` text (~53 characters) and the screenshot text (~90 characters) set natural widths that stretch **every** column — including the delimiter — to match the longest cell:

**Before (full aligned — header/delimiter stretched to natural data widths):**

```text
| #   | Area                                                  | Screenshot prefix                                                    |
| --- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| 5   | Task workspace is just a name for how we party so har | `05b`–`05d` (breadcrumbs, list, kanban); §5a bulk select (text-only) and this is how we do it |
```

The `Screenshot prefix` delimiter is padded to ~90 hyphens because that column's natural width comes from row 5's data. The whole row exceeds `printWidth` and soft-wraps in the editor.

**After (hybrid — leading columns at natural width, trailing column stretched to the longest single-line row that fits):**

```text
| #   | Area                                                  | Screenshot prefix |
| --- | ----------------------------------------------------- | ----------------- |
| 5   | Task workspace is just a name for how we party so har | `05b`–`05d` (breadcrumbs, list, kanban); §5a bulk select (text-only) and this is how we do it |
| 12  | Comments, links, dependencies, checklists, recurrence | `12-related`      |
```

What changed:

1. **`#` and `Area`** — keep natural width; pipes still align for these columns on every row that fits.
2. **`Screenshot prefix` header and delimiter** — stretch to the widest cell whose row still fits within `printWidth`. Here row 5's screenshot text overflows and the only other cell (`12-related`) is shorter than the header label, so the column settles at the header-label width (~17 characters). When a column has a mid-length cell that fits, it stretches to that cell instead.
3. **Row 5 screenshot cell** — stays on one line and extends past the delimiter; content is not wrapped or truncated. Its closing `|` ends at the natural content and does **not** line up with the shorter rows' `|` — that is intentional and cannot be fixed by padding (see [DEVELOP.md](./DEVELOP.md) "Don't try to align the closing pipe of overflow rows").
4. **Row 12** — `Screenshot prefix` cell pads to the layout width because it fits, so its closing pipe aligns with the header and delimiter.

---

## Related docs

- [README.md](./README.md) — install and configuration
- [DEVELOP.md](./DEVELOP.md) — tests and fixture regeneration
