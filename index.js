import * as markdown from "prettier/plugins/markdown";
import { printer } from "prettier/doc";

const MARKDOWN_PARSER = "markdown-compact-table-delimiters";
const MDX_PARSER = "mdx-compact-table-delimiters";
const MARKDOWN_AST_FORMAT = "mdast-compact-table-delimiters";
const MDX_AST_FORMAT = "mdast-mdx-compact-table-delimiters";

const baseMarkdownPrinter = markdown.printers.mdast;
const markdownLanguage = markdown.languages.find((language) => language.name === "Markdown");
const mdxLanguage = markdown.languages.find((language) => language.name === "MDX");

if (!markdownLanguage || !mdxLanguage) {
  throw new Error(
    "prettier-plugin-compact-markdown-table-delimiters requires Prettier's Markdown and MDX languages",
  );
}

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
  tableLayout: {
    category: "Markdown",
    type: "choice",
    default: "aligned",
    description:
      "How to lay out Markdown tables: pad columns to align pipes, or always keep them compact.",
    choices: [
      {
        value: "aligned",
        description:
          "Pad cells and delimiter hyphens so pipes line up (compact only when too wide for printWidth).",
      },
      {
        value: "compact",
        description:
          "Always trim cell padding and use minimum `---` delimiters.",
      },
    ],
  },
};

const plugin = {
  languages,
  options,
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

      // Render with LF so returned text is not CRLF-preconverted; Prettier applies
      // options.endOfLine once on the final string (avoids \r\r\n corruption).
      const rendered = printer.printDocToString(doc, {
        ...options,
        endOfLine: "lf",
      }).formatted;

      return compactMarkdownTableDelimiterRows(
        rendered,
        options.printWidth ?? 80,
        options.tableLayout ?? "aligned",
      );
    },
  };
}

export function compactMarkdownTableDelimiterRows(
  markdownText,
  printWidth = 80,
  tableLayout = "aligned",
) {
  const lines = markdownText.split("\n").map((line) => line.replace(/\r$/, ""));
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
        fenceMatch[2].length >= fence.length &&
        /^[ \t]*$/.test(line.slice(fenceMatch[0].length))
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
        isValidTableBlock(parsedRows)
      ) {
        compactedLines.push(
          ...formatTableBlock(parsedRows, printWidth, tableLayout),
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

function isValidTableBlock(parsedRows) {
  const delimiterIndex = parsedRows.findIndex((row) =>
    isDelimiterRow(row.cells),
  );

  if (delimiterIndex === -1) {
    return false;
  }

  // Single delimiter-only row, e.g. "| ---- | -------- |".
  if (parsedRows.length === 1) {
    return true;
  }

  // GFM tables place the delimiter row immediately after the header row.
  if (delimiterIndex !== 1 || isDelimiterRow(parsedRows[0].cells)) {
    return false;
  }

  return parsedRows[0].cells.length === parsedRows[1].cells.length;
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
  const cells = splitTableCells(row.trim());

  // Drop the empty cells produced by the optional leading and trailing pipes.
  // An escaped trailing pipe (`\|`) stays inside the last cell, so it never
  // leaves an empty cell behind and is not mistaken for the closing pipe.
  // The row is trimmed, so an exactly-empty first or last cell can only come
  // from a pipe at that edge.
  if (cells.length > 1 && cells[0] === "") {
    cells.shift();
  }
  if (cells.length > 1 && cells[cells.length - 1] === "") {
    cells.pop();
  }

  return {
    indent,
    cells: cells.map((cell) => cell.trim()),
    trailingWhitespace,
  };
}

// GFM splits cells on unescaped pipes only; `\|` is cell content, including
// inside code spans. Splitting on every `|` broke `a \| b` into two cells and
// rewrote it as `a \  | b`.
function splitTableCells(row) {
  const cells = [];
  let current = "";

  for (let index = 0; index < row.length; index++) {
    const character = row[index];

    if (character === "\\" && index + 1 < row.length) {
      current += character + row[index + 1];
      index++;
      continue;
    }

    if (character === "|") {
      cells.push(current);
      current = "";
      continue;
    }

    current += character;
  }

  cells.push(current);
  return cells;
}

function isDelimiterRow(cells) {
  return cells.length > 0 && cells.every((cell) => isDelimiterCell(cell));
}

function findDelimiterRow(rows) {
  return rows.find((row) => isDelimiterRow(row.cells));
}

function getContentRows(rows) {
  return rows.filter((row) => !isDelimiterRow(row.cells));
}

function getColumnWidths(rows) {
  const contentRows = getContentRows(rows);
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
  const delimiterRow = findDelimiterRow(rows);

  if (!delimiterRow) {
    return rows[0]?.cells.map(() => "left") ?? [];
  }

  return delimiterRow.cells.map((cell) => parseDelimiterCell(cell).alignment);
}

function getTableRowLength(indent, cells) {
  return `${indent}| ${cells.join(" | ")} |`.length;
}

function getMinColumnWidths(rows, columnCount) {
  // A delimiter cell always renders at least `colonCount + 3` characters
  // (formatDelimiterCellToWidth), so each column must be at least that wide or
  // its content cells pad narrower than its own delimiter and the pipes
  // misalign. Colon count comes from the actual delimiter cell, not the
  // abstract alignment, since `:---` (1 colon) and `---` (0 colons) both read
  // as "left".
  const delimiterRow = findDelimiterRow(rows);

  return Array.from({ length: columnCount }, (_, columnIndex) => {
    const cell = delimiterRow?.cells[columnIndex] ?? "";
    return 3 + parseDelimiterCell(cell).colonCount;
  });
}

function getLayoutColumnWidths(contentRows, naturalWidths, printWidth, minColumnWidths) {
  const columnCount = naturalWidths.length;
  const indentLength = contentRows[0]?.indent.length ?? 0;
  // Each column's floor is its delimiter minimum (GFM `---` plus any alignment
  // colons), so the header row never overflows, stays on a single line within
  // printWidth, and never pads narrower than its own delimiter cell.
  const minWidth = (columnIndex) => minColumnWidths[columnIndex] ?? 3;
  const headerWidths = (contentRows[0]?.cells ?? []).map((cell, columnIndex) =>
    Math.max(minWidth(columnIndex), cell.length),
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

    const headerWidth = headerWidths[columnIndex] ?? minWidth(columnIndex);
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
    layoutWidths.push(Math.max(minWidth(columnIndex), headerWidth, widest));
  }

  return layoutWidths.map((width, columnIndex) =>
    Math.max(minWidth(columnIndex), width),
  );
}

function formatTableBlock(rows, printWidth, tableLayout) {
  if (tableLayout === "compact") {
    return formatCompactBlock(rows);
  }

  const columnAlignments = getColumnAlignments(rows);
  const contentRows = getContentRows(rows);
  const naturalColumnWidths = getColumnWidths(rows);
  // Floor every column to its delimiter minimum so content cells never pad
  // narrower than their own `---`/`:---:` delimiter and the pipes stay aligned.
  const minColumnWidths = getMinColumnWidths(rows, naturalColumnWidths.length);
  const fullColumnWidths = naturalColumnWidths.map((width, columnIndex) =>
    Math.max(width, minColumnWidths[columnIndex]),
  );

  if (contentRows.length === 0) {
    return formatCompactBlock(rows);
  }

  const fullAlignedRows = mapAlignedRows(
    rows,
    fullColumnWidths,
    columnAlignments,
  );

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
    minColumnWidths,
  );
  const hybridDelimiterRow = formatAlignedDelimiterRow(
    findDelimiterRow(rows) ?? {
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
    return formatCompactBlock(rows);
  }

  // Header, delimiter, and data rows all pad to the same layout widths, so
  // pipes line up for every cell that fits; only cells longer than their
  // layout width overflow on one line (handled inside padCell). Overflow rows
  // end at their natural content — their closing pipe is intentionally not
  // realigned (see DEVELOP.md "Don't try to align the closing pipe of overflow
  // rows").
  return formatAlignedBlock(rows, layoutWidths, columnAlignments);
}

function mapAlignedRows(rows, columnWidths, columnAlignments) {
  return rows.map((row) => {
    if (isDelimiterRow(row.cells)) {
      return formatAlignedDelimiterRow(row, columnWidths);
    }

    return formatAlignedContentRow(row, columnWidths, columnAlignments);
  });
}

function formatAlignedBlock(rows, columnWidths, columnAlignments) {
  return mapAlignedRows(rows, columnWidths, columnAlignments).map((row) =>
    formatTableLine(row),
  );
}

function formatCompactBlock(rows) {
  return rows.map((row) => formatTableLine(formatCompactTableRow(row)));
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
  const { leftAligned, rightAligned, colonCount } = parseDelimiterCell(cell);
  // GFM requires at least three hyphens per delimiter cell.
  const hyphenCount = Math.max(3, width - colonCount);

  return renderDelimiterCell(leftAligned, rightAligned, hyphenCount);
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
  // Prettier's own table printer emits `:--`, `--:` and `:-:` for 3-wide aligned
  // columns, so accept any delimiter at least 3 characters long (colons count).
  return /^(?=.{3,}$):?-+:?$/.test(cell);
}

function parseDelimiterCell(cell) {
  const leftAligned = cell.startsWith(":");
  const rightAligned = cell.endsWith(":");
  const colonCount = (leftAligned ? 1 : 0) + (rightAligned ? 1 : 0);
  let alignment = "left";

  if (leftAligned && rightAligned) {
    alignment = "center";
  } else if (rightAligned) {
    alignment = "right";
  }

  return { leftAligned, rightAligned, colonCount, alignment };
}

function renderDelimiterCell(leftAligned, rightAligned, hyphenCount) {
  return `${leftAligned ? ":" : ""}${"-".repeat(hyphenCount)}${rightAligned ? ":" : ""}`;
}

function compactDelimiterCell(cell) {
  const { leftAligned, rightAligned } = parseDelimiterCell(cell);
  return renderDelimiterCell(leftAligned, rightAligned, 3);
}
