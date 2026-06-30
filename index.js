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

const plugin = {
  languages,
  parsers,
  printers,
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
      // just the Markdown table rows (headers, data, and delimiter rows).
      if (path.node?.type !== "root" || options.parentParser) {
        return doc;
      }

      const rendered = printer.printDocToString(doc, options).formatted;

      return compactMarkdownTableDelimiterRows(
        rendered,
        options.printWidth ?? 80,
      );
    },
  };
}

export function compactMarkdownTableDelimiterRows(
  markdownText,
  printWidth = 80,
) {
  const lines = markdownText.split("\n");
  const compactedLines = [];
  let fence = null;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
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
      index++;
      continue;
    }

    if (fenceMatch) {
      fence = {
        character: fenceMatch[2][0],
        length: fenceMatch[2].length,
      };
      compactedLines.push(line);
      index++;
      continue;
    }

    if (isTableRow(line)) {
      const blockStart = index;
      while (index < lines.length && isTableRow(lines[index])) {
        index++;
      }

      const block = lines.slice(blockStart, index);
      const parsedRows = block.map(parseTableRow).filter(Boolean);

      if (
        parsedRows.length === block.length &&
        parsedRows.some((row) => isDelimiterRow(row.cells))
      ) {
        compactedLines.push(
          ...formatTableBlock(parsedRows, printWidth),
        );
        continue;
      }

      compactedLines.push(...block);
      continue;
    }

    compactedLines.push(line);
    index++;
  }

  return compactedLines.join("\n");
}

function isTableRow(line) {
  const match = line.match(/^( {0,3})(.*?)(\s*)$/);
  if (!match) {
    return false;
  }

  return match[2].trim().includes("|");
}

function parseTableRow(line) {
  const match = line.match(/^( {0,3})(.*?)(\s*)$/);
  if (!match) {
    return null;
  }

  const [, indent, row, trailingWhitespace] = match;
  let body = row.trim();

  if (body.startsWith("|")) {
    body = body.slice(1);
  }
  if (body.endsWith("|")) {
    body = body.slice(0, -1);
  }

  return {
    indent,
    cells: body.split("|").map((cell) => cell.trim()),
    trailingWhitespace,
  };
}

function isDelimiterRow(cells) {
  return cells.length > 0 && cells.every((cell) => isDelimiterCell(cell));
}

function getColumnWidths(rows) {
  const contentRows = rows.filter((row) => !isDelimiterRow(row.cells));
  if (contentRows.length === 0) {
    return [];
  }

  const columnCount = Math.max(...contentRows.map((row) => row.cells.length));

  return Array.from({ length: columnCount }, (_, columnIndex) =>
    Math.max(
      ...contentRows.map((row) => (row.cells[columnIndex] ?? "").length),
    ),
  );
}

function getColumnAlignments(rows) {
  const delimiterRow = rows.find((row) => isDelimiterRow(row.cells));

  if (!delimiterRow) {
    return rows[0]?.cells.map(() => "left") ?? [];
  }

  return delimiterRow.cells.map((cell) => {
    if (cell.startsWith(":") && cell.endsWith(":")) {
      return "center";
    }
    if (cell.endsWith(":")) {
      return "right";
    }
    return "left";
  });
}

function getTableRowLength(indent, cells) {
  return `${indent}| ${cells.join(" | ")} |`.length;
}

function getLayoutColumnWidths(contentRows, naturalWidths, printWidth) {
  const columnCount = naturalWidths.length;
  const indentLength = contentRows[0]?.indent.length ?? 0;
  // The header label (GFM minimum 3) is the floor for every column, so the
  // header row never overflows and stays on a single line within printWidth.
  const headerWidths = (contentRows[0]?.cells ?? []).map((cell) =>
    Math.max(3, cell.length),
  );
  const layoutWidths = [];

  for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
    const assignedSum = layoutWidths.reduce((sum, width) => sum + width, 0);
    // Non-content characters in the rendered row: the indent, plus "| " / " | "
    // / " |" pipes and separators. getTableRowLength expands to
    // indent + sum(cellWidths) + 3 * columnCount + 1.
    const fixed = indentLength + 3 * columnCount + 1;
    // Reserve at least each later column's header-label width so their headers
    // still fit; then this column may use whatever budget is left.
    const reservedForLater = headerWidths
      .slice(columnIndex + 1)
      .reduce((sum, width) => sum + width, 0);
    const maxAllowed = printWidth - fixed - assignedSum - reservedForLater;

    const headerWidth = headerWidths[columnIndex] ?? 3;
    const natural = naturalWidths[columnIndex];
    if (natural <= maxAllowed) {
      // Whole column fits at natural width; pipes align for every cell.
      layoutWidths.push(natural);
      continue;
    }

    // Column is too wide to show in full: stretch it to the widest cell whose
    // row still fits within printWidth (the longest single-line row), but never
    // below the header label. Cells longer than that overflow on one line and
    // push their closing pipe right.
    const fittingCellWidths = contentRows
      .map((row) => (row.cells[columnIndex] ?? "").length)
      .filter((length) => length <= maxAllowed);
    const widest = fittingCellWidths.length ? Math.max(...fittingCellWidths) : 0;
    layoutWidths.push(Math.max(3, headerWidth, widest));
  }

  return layoutWidths.map((width) => Math.max(3, width));
}

function formatTableBlock(rows, printWidth) {
  const columnAlignments = getColumnAlignments(rows);
  const contentRows = rows.filter((row) => !isDelimiterRow(row.cells));
  const fullColumnWidths = getColumnWidths(rows);

  if (contentRows.length === 0) {
    return rows.map((row) => formatTableLine(formatCompactTableRow(row)));
  }

  const fullAlignedRows = rows.map((row) => {
    if (isDelimiterRow(row.cells)) {
      return formatAlignedDelimiterRow(row, fullColumnWidths);
    }

    return formatAlignedContentRow(row, fullColumnWidths, columnAlignments);
  });

  if (
    fullAlignedRows.every((row, rowIndex) =>
      getTableRowLength(rows[rowIndex].indent, row.cells) <= printWidth,
    )
  ) {
    return fullAlignedRows.map((row) => formatTableLine(row));
  }

  const layoutWidths = getLayoutColumnWidths(
    contentRows,
    fullColumnWidths,
    printWidth,
  );
  const hybridDelimiterRow = formatAlignedDelimiterRow(
    rows.find((row) => isDelimiterRow(row.cells)) ?? {
      indent: contentRows[0].indent,
      cells: layoutWidths.map(() => "---"),
      trailingWhitespace: "",
    },
    layoutWidths,
  );

  if (
    getTableRowLength(hybridDelimiterRow.indent, hybridDelimiterRow.cells) >
    printWidth
  ) {
    return rows.map((row) => formatTableLine(formatCompactTableRow(row)));
  }

  // Header, delimiter, and data rows all pad to the same layout widths, so
  // pipes line up for every cell that fits; only cells longer than their
  // layout width overflow on one line (handled inside padCell). Overflow rows
  // end at their natural content — their closing pipe is intentionally not
  // realigned (see DEVELOP.md "Don't try to align the closing pipe of overflow
  // rows").
  return rows.map((row) => {
    if (isDelimiterRow(row.cells)) {
      return formatTableLine(formatAlignedDelimiterRow(row, layoutWidths));
    }

    return formatTableLine(
      formatAlignedContentRow(row, layoutWidths, columnAlignments),
    );
  });
}

function formatAlignedContentRow(row, columnWidths, columnAlignments) {
  const cells = row.cells.map((cell, columnIndex) => {
    const width = columnWidths[columnIndex] ?? cell.length;
    const alignment = columnAlignments[columnIndex] ?? "left";

    return padCell(cell, width, alignment);
  });

  return { indent: row.indent, cells, trailingWhitespace: row.trailingWhitespace };
}

function formatAlignedDelimiterRow(row, columnWidths) {
  if (columnWidths.length === 0) {
    return formatCompactTableRow(row);
  }

  const cells = row.cells.map((cell, columnIndex) => {
    const width = columnWidths[columnIndex] ?? cell.length;
    return formatDelimiterCellToWidth(cell, width);
  });

  return { indent: row.indent, cells, trailingWhitespace: row.trailingWhitespace };
}

function formatCompactTableRow(row) {
  const cells = isDelimiterRow(row.cells)
    ? row.cells.map((cell) => compactDelimiterCell(cell))
    : row.cells;

  return { indent: row.indent, cells, trailingWhitespace: row.trailingWhitespace };
}

function formatDelimiterCellToWidth(cell, width) {
  const leftAligned = cell.startsWith(":");
  const rightAligned = cell.endsWith(":");
  const colonCount = (leftAligned ? 1 : 0) + (rightAligned ? 1 : 0);
  // GFM requires at least three hyphens per delimiter cell.
  const hyphenCount = Math.max(3, width - colonCount);

  return `${leftAligned ? ":" : ""}${"-".repeat(hyphenCount)}${rightAligned ? ":" : ""}`;
}

function formatTableLine(row) {
  return `${row.indent}| ${row.cells.join(" | ")} |${row.trailingWhitespace}`;
}

function padCell(content, width, alignment) {
  if (content.length >= width) {
    return content;
  }

  const padding = width - content.length;

  if (alignment === "right") {
    return `${" ".repeat(padding)}${content}`;
  }

  if (alignment === "center") {
    const leftPadding = Math.floor(padding / 2);
    return `${" ".repeat(leftPadding)}${content}${" ".repeat(padding - leftPadding)}`;
  }

  return `${content}${" ".repeat(padding)}`;
}

function isDelimiterCell(cell) {
  return /^:?-{3,}:?$/.test(cell);
}

function compactDelimiterCell(cell) {
  const leftAligned = cell.startsWith(":");
  const rightAligned = cell.endsWith(":");
  return `${leftAligned ? ":" : ""}${"-".repeat(3)}${rightAligned ? ":" : ""}`;
}
