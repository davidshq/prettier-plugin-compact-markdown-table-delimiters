# prettier-plugin-compact-markdown-table-delimiters

A small Prettier 3 plugin that formats Markdown normally, but keeps Markdown tables compact by trimming padded cells and shortening delimiter rows.

## Install locally

```sh
npm install --save-dev ./prettier-plugin-compact-markdown-table-delimiters
```

## Configure

`prettier.config.js` (or `prettier.config.mjs` if not using ESM):

```js
import compactMarkdownTableDelimiters from "prettier-plugin-compact-markdown-table-delimiters";

/** @type {import("prettier").Config} */
const config = {
  plugins: [compactMarkdownTableDelimiters],
  overrides: [
    {
      files: ["*.md", "**/*.md"],
      options: {
        parser: "markdown-compact-table-delimiters",
      },
    },
    {
      files: ["*.mdx", "**/*.mdx"],
      options: {
        parser: "mdx-compact-table-delimiters",
      },
    },
  ],
};

export default config;
```

### Options

| Option        | Values                   | Default   | Effect |
| ------------- | ------------------------ | --------- | ------ |
| `tableLayout` | `"aligned"`, `"compact"` | `aligned` | `aligned` pads cells and delimiter hyphens so pipes line up. `compact` always trims padding and uses minimum `---` delimiters (alignment colons kept), which keeps diffs small when one cell changes. |

```js
const config = {
  plugins: [compactMarkdownTableDelimiters],
  tableLayout: "compact", // omit for the default aligned layout
};
```

Then run:

```sh
npx prettier --write "**/*.md"
```

## Development

See [DEVELOP.md](./DEVELOP.md) for running tests, regenerating the `example.md` snapshot fixture, and test coverage notes.

See [RULES.md](./RULES.md) for the full list of table formatting rules.

## Notes

This plugin wraps Prettier's built-in Markdown parser and printer. Since Prettier does not expose a final output postprocess hook, the plugin renders the root Markdown doc to text and then reformats table rows. When every aligned row fits within `printWidth`, delimiter cells use hyphens matching each column width and content columns align the same way. When some rows are too long for full alignment, it uses a hybrid layout: leading columns keep natural width, a column that no longer fits stretches to the longest single-line row that still fits within `printWidth` (never below its header label), and overflowing data rows stay on one line (ending at their natural content). Header and delimiter rows always fit within `printWidth`. When even the minimum layout delimiter row exceeds `printWidth`, it falls back to compact layout with minimum `---` delimiters and no extra padding. See [RULES.md](./RULES.md) for the full rule set. Alignment markers (`:---`, `---:`, `:---:`) are preserved. Embedded Markdown code fences are left to Prettier's normal output.
