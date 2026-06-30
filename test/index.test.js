import assert from "node:assert/strict";
import { test } from "node:test";
import prettier from "prettier";

import plugin, { compactMarkdownTableDelimiterRows } from "../index.js";

test("compactMarkdownTableDelimiterRows compacts wide delimiter rows", () => {
  const input = [
    "| Name | Description                         |",
    "| ---- | ----------------------------------- |",
    "| foo  | a very very very long description   |",
  ].join("\n");

  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(
    output,
    [
      "| Name | Description                         |",
      "| --- | --- |",
      "| foo  | a very very very long description   |",
    ].join("\n"),
  );
});

test("compactMarkdownTableDelimiterRows preserves alignment markers", () => {
  const input = "| :--- | ---: | :---: |";
  const output = compactMarkdownTableDelimiterRows(input);

  assert.equal(output, "| :--- | ---: | :---: |");
});

test("compactMarkdownTableDelimiterRows respects custom delimiter length", () => {
  const input = "| ---- | -------- |";
  const output = compactMarkdownTableDelimiterRows(input, 5);

  assert.equal(output, "| ----- | ----- |");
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

test("prettier.format keeps delimiter rows compact via the plugin parser", async () => {
  const input = [
    "| Name | Description |",
    "| --- | --- |",
    "| foo | a very very very long description |",
  ].join("\n");

  const output = await prettier.format(input, {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
  });

  assert.match(output, /\| --- \| --- \|\n/);
  assert.doesNotMatch(output, /\| ---- \|/);
});

test("prettier.format applies markdownTableDelimiterLength", async () => {
  const input = "| Name | Description |\n| --- | --- |\n| foo | bar |\n";

  const output = await prettier.format(input, {
    parser: "markdown-compact-table-delimiters",
    plugins: [plugin],
    markdownTableDelimiterLength: 5,
  });

  assert.match(output, /\| ----- \| ----- \|\n/);
});
