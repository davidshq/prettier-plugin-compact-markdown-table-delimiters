import * as markdown from "prettier/plugins/markdown";
import { printer } from "prettier/doc";

const MARKDOWN_PARSER = "markdown-compact-table-delimiters";
const MDX_PARSER = "mdx-compact-table-delimiters";
const MARKDOWN_AST_FORMAT = "mdast-compact-table-delimiters";
const MDX_AST_FORMAT = "mdast-mdx-compact-table-delimiters";

const baseMarkdownPrinter = markdown.printers.mdast;
const markdownLanguage = markdown.languages.find((language) => language.name === "Markdown");
const mdxLanguage = markdown.languages.find((language) => language.name === "MDX");

const languages = [
  {
    ...markdownLanguage,
    name: "Markdown Compact Table Delimiters",
    parsers: [MARKDOWN_PARSER],
  },
  {
    ...mdxLanguage,
    name: "MDX Compact Table Delimiters",
    parsers: [MDX_PARSER],
  },
];

const parsers = {
  [MARKDOWN_PARSER]: {
    ...markdown.parsers.markdown,
    astFormat: MARKDOWN_AST_FORMAT,
  },
  [MDX_PARSER]: {
    ...markdown.parsers.mdx,
    astFormat: MDX_AST_FORMAT,
  },
};

const printers = {
  [MARKDOWN_AST_FORMAT]: createCompactTableDelimiterPrinter(),
  [MDX_AST_FORMAT]: createCompactTableDelimiterPrinter(),
};

const options = {
  markdownTableDelimiterLength: {
    type: "int",
    category: "Markdown",
    default: 3,
    description:
      "Number of hyphens to use in Markdown table delimiter cells (minimum 3).",
  },
};

const plugin = {
  languages,
  parsers,
  printers,
  options,
};

export default plugin;

function createCompactTableDelimiterPrinter() {
  return {
    ...baseMarkdownPrinter,
    print(path, options, print) {
      const doc = baseMarkdownPrinter.print(path, options, print);

      // Prettier does not expose a final output postprocessor hook for plugins.
      // So we delegate all normal Markdown formatting to Prettier's built-in
      // Markdown printer, render only the root document to text, then compact
      // just the Markdown table delimiter rows.
      if (path.node?.type !== "root" || options.parentParser) {
        return doc;
      }

      const rendered = printer.printDocToString(doc, options).formatted;
      const delimiterLength = Math.max(
        3,
        Number(options.markdownTableDelimiterLength) || 3,
      );

      return compactMarkdownTableDelimiterRows(rendered, delimiterLength);
    },
  };
}

export function compactMarkdownTableDelimiterRows(markdownText, delimiterLength = 3) {
  const lines = markdownText.split("\n");
  const compactedLines = [];
  let fence = null;

  for (const line of lines) {
    const fenceMatch = line.match(/^( {0,3})(`{3,}|~{3,})/);

    if (fence) {
      compactedLines.push(line);
      if (
        fenceMatch &&
        fenceMatch[2][0] === fence.character &&
        fenceMatch[2].length >= fence.length
      ) {
        fence = null;
      }
      continue;
    }

    if (fenceMatch) {
      fence = {
        character: fenceMatch[2][0],
        length: fenceMatch[2].length,
      };
      compactedLines.push(line);
      continue;
    }

    compactedLines.push(compactDelimiterRow(line, delimiterLength) ?? line);
  }

  return compactedLines.join("\n");
}

function compactDelimiterRow(line, delimiterLength) {
  const match = line.match(/^( {0,3})(.*?)(\s*)$/);
  if (!match) {
    return null;
  }

  const [, indent, row, trailingWhitespace] = match;
  const trimmedRow = row.trim();

  if (!trimmedRow.includes("|")) {
    return null;
  }

  let body = trimmedRow;
  if (body.startsWith("|")) {
    body = body.slice(1);
  }
  if (body.endsWith("|")) {
    body = body.slice(0, -1);
  }

  const cells = body.split("|").map((cell) => cell.trim());

  if (cells.length === 0 || cells.some((cell) => !isDelimiterCell(cell))) {
    return null;
  }

  const compactCells = cells.map((cell) =>
    compactDelimiterCell(cell, delimiterLength),
  );
  return `${indent}| ${compactCells.join(" | ")} |${trailingWhitespace}`;
}

function isDelimiterCell(cell) {
  return /^:?-{3,}:?$/.test(cell);
}

function compactDelimiterCell(cell, delimiterLength) {
  const leftAligned = cell.startsWith(":");
  const rightAligned = cell.endsWith(":");
  return `${leftAligned ? ":" : ""}${"-".repeat(delimiterLength)}${rightAligned ? ":" : ""}`;
}
