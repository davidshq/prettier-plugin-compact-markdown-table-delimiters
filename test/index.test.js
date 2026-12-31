import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import prettier from "prettier";

import plugin, { compactMarkdownTableDelimiterRows } from "../index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(__dirname, "fixtures");

function getPipeColumns(line) {
  return [...line.matchAll(/\|/g)].map((match) => match.index);
}

test("compactMarkdownTableDelimiterRows aligns columns when rows fit printWidth", () => {
  const input = [
    "| Name | Description                         |",
    "| ---- | ----------------------------------- |",
    "| foo  | a very very very long description   |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(
    output,
    [
      "| Name | Description                       |",
      "| ---- | --------------------------------- |",
      "| foo  | a very very very long description |",
    ].join("\n"),
  );
});

test("compactMarkdownTableDelimiterRows uses hybrid layout when only some rows fit printWidth", () => {
  const input = [
    "| Doc | Purpose |",
    "| --- | --- |",
    "| [recommendation-perspectives.md](../recommendation-perspectives.md) | Product thesis and EF/ADHD/GTD lenses |",
  ].join("\n");

  // At a tight width the Doc column cannot show the long link, so it stays at
  // its header label and the link overflows on one line; Purpose still fits.
  const narrow = compactMarkdownTableDelimiterRows(input, 80).split("\n");
  assert.match(narrow[0], /^\| Doc \| Purpose +\|$/);
  assert.match(narrow[1], /^\| --- \| -+ \|$/);
  assert.ok(narrow[0].length <= 80);

  // With more room the Doc column stretches to the link (the longest row that
  // fits), so header, delimiter, and the link row share the Doc column edge.
  const output = compactMarkdownTableDelimiterRows(input, 90);
  const lines = output.split("\n");
  const pipeColumns = lines.map(getPipeColumns);

  assert.equal(pipeColumns[0][1], pipeColumns[1][1]);
  assert.equal(pipeColumns[0][1], pipeColumns[2][1]);
  assert.match(lines[0], /^\| Doc +\| Purpose \|$/);
  assert.match(lines[1], /^\| -{3,} \| -{3,} \|$/);
  assert.equal(lines[1].length, lines[0].length);
  assert.match(
    lines[2],
    /^\| \[recommendation-perspectives\.md\]\(\.\.\/recommendation-perspectives\.md\) \| Product thesis and EF\/ADHD\/GTD lenses \|$/,
  );
  assert.ok(lines[1].length <= 90);
});

test("compactMarkdownTableDelimiterRows uses left-priority hybrid layout for wide trailing columns", () => {
  const area = "Task workspace is just a name for how we party so har";
  const screenshot =
    "`05b`–`05d` (breadcrumbs, list, kanban); §5a bulk select (text-only) and this is how we do it";
  const input = [
    "| #   | Area                  | Screenshot prefix |",
    "| --- | --------------------- | ----------------- |",
    `| 5   | ${area} | ${screenshot} |`,
    "| 12  | Comments, links, dependencies, checklists, recurrence | `12-related` |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input, 120);
  const lines = output.split("\n");
  const pipeColumns = lines.map(getPipeColumns);

  assert.deepEqual(pipeColumns[0], pipeColumns[1]);
  assert.deepEqual(pipeColumns[0], pipeColumns[3]);
  assert.match(lines[0], /^\| #   \| Area {50}\| Screenshot prefix \|$/);
  assert.match(lines[1], /^\| --- \| -{53} \| -{17} \|$/);
  assert.match(lines[2], new RegExp(`^\\| 5   \\| ${area} \\| ${screenshot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\|$`));
  assert.ok(lines[2].length > lines[0].length);
  assert.match(
    lines[3],
    /^\| 12  \| Comments, links, dependencies, checklists, recurrence \| `12-related` {6}\|$/,
  );
  assert.ok(lines[0].length <= 120);
  assert.ok(lines[1].length <= 120);
});

test("compactMarkdownTableDelimiterRows uses hybrid layout for sprint-style tables wider than printWidth", () => {
  const input = [
    "| Sprint | Scope |",
    "| --- | --- |",
    "| **A** | Tier 1 (#1–7) — validation, copy, destructive ordering. |",
    "| **B** | Mobile tables (#8–9) + trash search (#11–12) + settings descriptions/timezone (#13–14). |",
    "| **C** | Terminology + explainer (#15–16) + workspace/bulk/kanban discoverability (#17–22). |",
    "| **Backlog** | Tier 3 and anything API-blocked or roadmap-sized. |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input, 80);
  const lines = output.split("\n");
  const pipeColumns = lines.map(getPipeColumns);

  assert.ok(lines[0].length <= 80);
  assert.ok(lines[1].length <= 80);
  // Sprint keeps its natural width; Scope stretches to the longest row that
  // fits (the **A** row), so header, delimiter, **A**, and **Backlog** align.
  assert.deepEqual(pipeColumns[0], pipeColumns[1]);
  assert.deepEqual(pipeColumns[0], pipeColumns[2]);
  assert.deepEqual(pipeColumns[0], pipeColumns[5]);
  assert.match(lines[0], /^\| Sprint +\| Scope +\|$/);
  assert.match(lines[2], /^\| \*\*A\*\* +\| Tier 1 \(#1–7\)/);
  assert.match(lines[5], /^\| \*\*Backlog\*\* \| Tier 3 /);
  // Rows longer than the Scope column overflow on one line past it.
  assert.ok(lines[3].length > lines[0].length);
  assert.ok(lines[4].length > lines[0].length);
  assert.doesNotMatch(output, /^\| -{80,} \| -{80,} \|$/m);
});

test("compactMarkdownTableDelimiterRows uses hybrid layout when delimiter row fits but rows differ in length", () => {
  const input = [
    "| Column | Meaning |",
    "| --- | --- |",
    "| **Current** | Live app captured from local seed data (no mockups). |",
    "| **Recommended** | Same UI with proposed controls or copy injected in-page. Changed regions are ringed in emerald (`outline` + glow). Not shipped features — they illustrate audit recommendations. |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input, 120);
  const lines = output.split("\n");
  const pipeColumns = lines.map(getPipeColumns);

  assert.deepEqual(pipeColumns[0], pipeColumns[1]);
  assert.deepEqual(pipeColumns[0], pipeColumns[2]);
  assert.match(lines[0], /^\| Column +\| Meaning +\|$/);
  assert.match(lines[1], /^\| -{3,} \| -{3,} \|$/);
  assert.match(lines[2], /^\| \*\*Current\*\* +\| Live app captured/);
  assert.ok(lines[0].length <= 120);
  assert.ok(lines[1].length <= 120);
  assert.ok(lines[3].length > lines[0].length);
  assert.match(lines[3], /^\| \*\*Recommended\*\* \| Same UI with proposed controls/);
});

test("compactMarkdownTableDelimiterRows uses hybrid layout when delimiter row fits at minimum width", () => {
  const input = [
    "| xy | a |",
    "| --- | --- |",
    "| z | hello |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input, 13);

  assert.equal(
    output,
    ["| xy  | a   |", "| --- | --- |", "| z   | hello |"].join("\n"),
  );
});

test("compactMarkdownTableDelimiterRows preserves alignment markers", () => {
  const input = "| :--- | ---: | :---: |";
  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(output, "| :--- | ---: | :---: |");
});

test("compactMarkdownTableDelimiterRows pads content cells for left, right, and center alignment", () => {
  const output = compactMarkdownTableDelimiterRows(
    [
      "| A | B | C |",
      "| :--- | ---: | :---: |",
      "| 1 | 2 | 3 |",
    ].join("\n"),
    80,
  );

  assert.equal(
    output,
    [
      "| A    |    B |   C   |",
      "| :--- | ---: | :---: |",
      "| 1    |    2 |   3   |",
    ].join("\n"),
  );
});

test("compactMarkdownTableDelimiterRows preserves trailing whitespace on table lines", () => {
  const output = compactMarkdownTableDelimiterRows(
    ["| A | B |  ", "| --- | --- |", "| 1 | 2 |"].join("\n"),
    80,
  );

  assert.equal(
    output,
    ["| A   | B   |  ", "| --- | --- |", "| 1   | 2   |"].join("\n"),
  );
});

test("compactMarkdownTableDelimiterRows pads narrow columns to the delimiter minimum width", () => {
  // A column whose content is 1-2 chars must still pad to 3 so its cells line
  // up with its own `---` delimiter (regression: it used to stay width 1).
  const output = compactMarkdownTableDelimiterRows(
    ["| A |", "| --- |", "| 1 |"].join("\n"),
    80,
  );

  assert.equal(output, ["| A   |", "| --- |", "| 1   |"].join("\n"));
});

test("compactMarkdownTableDelimiterRows floors narrow columns to delimiter width including alignment colons", () => {
  // `:---`/`---:` delimiters render 4 wide and `:---:` 5 wide; narrow columns
  // must floor to that so content cells align with the delimiter row.
  const output = compactMarkdownTableDelimiterRows(
    ["| A | B | C |", "| :--- | ---: | :---: |", "| 1 | 2 | 3 |"].join("\n"),
    80,
  );
  const lines = output.split("\n");
  const pipeColumns = lines.map(getPipeColumns);

  assert.deepEqual(pipeColumns[0], pipeColumns[1]);
  assert.deepEqual(pipeColumns[0], pipeColumns[2]);
  assert.equal(lines[1], "| :--- | ---: | :---: |");
  assert.match(lines[0], /^\| A {4}\| {4}B \| {3}C {3}\|$/);
});

test("compactMarkdownTableDelimiterRows compacts delimiter-only rows to minimum hyphens", () => {
  const input = "| ---- | -------- |";
  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(output, "| --- | --- |");
});

test("compactMarkdownTableDelimiterRows ignores delimiter-like rows in code fences", () => {
  const input = [
    "```md",
    "| ---- | -------- |",
    "```",
    "| ---- | -------- |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(
    output,
    ["```md", "| ---- | -------- |", "```", "| --- | --- |"].join("\n"),
  );
});

test("only spaces and tabs may follow a closing fence", () => {
  for (const marker of ["```", "~~~"]) {
    const block = [
      marker + "text",
      marker + "  not a closer",
      "| ---- | -------- |",
      "  " + marker + marker + " \t",
    ].join("\n");

    assert.equal(
      compactMarkdownTableDelimiterRows(block + "\n| ---- | -------- |"),
      block + "\n| --- | --- |",
    );
  }
});

test("prettier.format keeps an ignored code sample intact and compacts the next table", async () => {
  const block = [
    "<!-- prettier-ignore -->",
    "```text",
    "```data",
    "| Name | Item |",
    "| -------- | -------- |",
    "| a | b |",
    "```",
  ].join("\n");
  const table = "| Name | Item |\n| --- | --- |\n| a | b |\n";
  const input = block + "\n\n" + table;
  const options = {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
    tableLayout: "compact",
  };

  const output = await prettier.format(input, options);
  assert.equal(output, input);
  assert.equal(await prettier.format(output, options), output);
});

test("prettier.format aligns delimiter rows with column widths via the plugin parser", async () => {
  const input = [
    "| Name | Description |",
    "| --- | --- |",
    "| foo | a very very very long description |",
  ].join("\n");

  const output = await prettier.format(input, {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
  });

  assert.match(output, /\| ---- \| -{3,}/);
  assert.match(output, /\| Name \| Description\s+\|/);
  assert.match(output, /\| foo  \| a very very very long description \|/);
});

test("prettier.format compacts tables via the MDX parser", async () => {
  const input = [
    "| Name | Description |",
    "| --- | --- |",
    "| foo | bar |",
    "",
    "export const x = 1;",
  ].join("\n");

  const output = await prettier.format(input, {
    parser: "mdx-compact-table-delimiters",
    plugins: [plugin],
  });

  assert.match(output, /\| ---- \| -{3,}\s+\|/);
  assert.match(output, /\| foo  \| bar\s+\|/);
  assert.match(output, /export const x = 1;/);
});

test("compactMarkdownTableDelimiterRows compacts CRLF input to LF output", () => {
  const input = [
    "| Name | Description |",
    "| ---- | ---------- |",
    "| foo | bar |",
  ].join("\r\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.doesNotMatch(output, /\r/);
  assert.equal(output.split("\n").length, 3);
  assert.match(output, /\| ---- \| -{3,} \|/);
  assert.match(output, /\| foo  \| bar\s+\|/);
});

test("compactMarkdownTableDelimiterRows leaves carriage-return-only tables unchanged", () => {
  const input = [
    "| ---- | -------- |",
    "| ---- | -------- |",
    "| foo | bar |",
  ].join("\r");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(output, input);
});

test("compactMarkdownTableDelimiterRows drops padding when a two-column table exceeds printWidth", () => {
  const input = [
    "| verylongcell | b |",
    "| --- | --- |",
    "| c | d |",
  ].join("\n");

  const printWidth = 10;
  const output = compactMarkdownTableDelimiterRows(input, printWidth);

  assert.match(output, /\| --- \| --- \|/);
  assert.match(output, /\| verylongcell \| b \|/);
  assert.match(output, /\| c \| d \|/);
  assert.doesNotMatch(output, /\| c            \| d \|/);
});

test("compactMarkdownTableDelimiterRows leaves ragged column counts with misaligned pipes", () => {
  const input = [
    "| A | B | C |",
    "| --- | --- | --- |",
    "| only two | cols |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);
  const pipeColumns = output.split("\n").map(getPipeColumns);

  assert.notDeepEqual(pipeColumns[0], pipeColumns[2]);
  assert.equal(pipeColumns[2].length, 3);
});

test("compactMarkdownTableDelimiterRows leaves prose with pipes and an orphaned delimiter unchanged", () => {
  const input = [
    "Use a | b syntax",
    "Or c | d here",
    "| --- | --- |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input, 80);

  assert.equal(output, input);
});

test("compactMarkdownTableDelimiterRows leaves list-prefixed pipe lines unchanged", () => {
  const input = [
    "- | A | B |",
    "  | --- | --- |",
    "  | 1 | 2 |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input, 80);

  assert.equal(output, input);
});

test("prettier.format with endOfLine crlf does not double carriage returns", async () => {
  const input = "| A | B |\n| --- | --- |\n| 1 | 2 |";

  const output = await prettier.format(input, {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
    endOfLine: "crlf",
  });

  assert.doesNotMatch(output, /\r\r\n/);
  assert.match(output, /\r\n/);
});

test("compactMarkdownTableDelimiterRows rewrites 4-space-indented tables with 3-space indent", () => {
  const input = [
    "    | Name | Desc |",
    "    | --- | --- |",
    "    | foo | bar |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.match(output, /^   \| Name \| Desc \|$/m);
  assert.match(output, /^   \| foo  \| bar  \|$/m);
  assert.doesNotMatch(output, /^    \|/m);
});

test("prettier.format produces stable output for example.md", async () => {
  const inputPath = path.join(__dirname, "..", "example.md");
  const expectedPath = path.join(fixturesDir, "example.formatted.md");
  const input = fs.readFileSync(inputPath, "utf8");
  const expected = fs.readFileSync(expectedPath, "utf8");

  const output = await prettier.format(input, {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
    printWidth: 120,
  });

  assert.equal(output, expected);
});

test("compactMarkdownTableDelimiterRows keeps escaped pipes inside their cell", () => {
  const input = [
    "| A | B |",
    "| --- | --- |",
    "| `a \\| b` | x |",
    "| Tasks \\| Projects | y |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(
    output,
    [
      "| A                 | B   |",
      "| ----------------- | --- |",
      "| `a \\| b`          | x   |",
      "| Tasks \\| Projects | y   |",
    ].join("\n"),
  );
});

test("compactMarkdownTableDelimiterRows keeps an escaped pipe at the end of the last cell", () => {
  const input = ["| A | B |", "| --- | --- |", "| 1 | ends \\| |"].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.match(output, /^\| 1 +\| ends \\\| \|$/m);
});

test("prettier.format is idempotent on tables with escaped pipes", async () => {
  const input = "| A | B |\n| --- | --- |\n| `a \\| b` | x |\n| plain | y |\n";
  const options = {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
  };

  const once = await prettier.format(input, options);
  const twice = await prettier.format(once, options);

  assert.match(once, /`a \\\| b`/);
  assert.equal(twice, once);
});

test("tableLayout defaults to aligned", async () => {
  const input = "| A | Longer |\n| --- | --- |\n| 1 | 2 |\n";
  const options = { parser: "markdown-compact-table-delimiters", plugins: [plugin] };

  const output = await prettier.format(input, options);

  assert.equal(output, await prettier.format(input, { ...options, tableLayout: "aligned" }));
  assert.equal(output, "| A   | Longer |\n| --- | ------ |\n| 1   | 2      |\n");
});

test("tableLayout compact trims padding and keeps minimum delimiters", async () => {
  const input = "| A   | Longer |\n| :-- | -----: |\n| 1   | 2      |\n";
  const options = {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
    tableLayout: "compact",
  };

  const output = await prettier.format(input, options);

  assert.equal(output, "| A | Longer |\n| :--- | ---: |\n| 1 | 2 |\n");
  assert.equal(await prettier.format(output, options), output);
});

test("tableLayout compact keeps escaped pipes and alignment markers", async () => {
  const input = "| `a \\| b` | x |\n|:-:|--:|\n| long cell \\| | y |\n";
  const options = {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
    tableLayout: "compact",
  };

  const output = await prettier.format(input, options);

  assert.equal(output, "| `a \\| b` | x |\n| :---: | ---: |\n| long cell \\| | y |\n");
});

test("tableLayout rejects unknown values", async () => {
  await assert.rejects(
    prettier.format("| A |\n| --- |\n", {
      parser: "markdown-compact-table-delimiters",
      plugins: [plugin],
      tableLayout: "wide",
    }),
  );
});

test("compactMarkdownTableDelimiterRows recognizes Prettier's 3-wide aligned delimiters", () => {
  const input = ["| A | B | C |", "| :-- | --: | :-: |", "| 1 | 2 | 3 |"].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(
    output,
    ["| A    |    B |   C   |", "| :--- | ---: | :---: |", "| 1    |    2 |   3   |"].join("\n"),
  );
});
