# prettier-plugin-compact-markdown-table-delimiters

A small Prettier 3 plugin that formats Markdown normally, but keeps Markdown table delimiter rows compact.

## Example

Prettier normally turns this:

```md
| Name | Description |
| --- | --- |
| foo | a very very very long description |
```

into this:

```md
| Name | Description                         |
| ---- | ----------------------------------- |
| foo  | a very very very long description   |
```

With this plugin/parser, the delimiter row stays compact:

```md
| Name | Description                       |
| --- | --- |
| foo  | a very very very long description |
```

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

Then run:

```sh
npx prettier --write "**/*.md"
```

## Option

The delimiter hyphen count defaults to `3` (Markdown requires at least 3).

```js
const config = {
  markdownTableDelimiterLength: 3,
};
```

Alignment markers are preserved:

```md
| Left | Right | Center |
| :--- | ---: | :---: |
```

## Development

```sh
npm test
```

## Notes

This plugin wraps Prettier's built-in Markdown parser and printer. Since Prettier does not expose a final output postprocess hook, the plugin renders the root Markdown doc to text and then compacts top-level table delimiter rows. Embedded Markdown code fences are left to Prettier's normal output.
