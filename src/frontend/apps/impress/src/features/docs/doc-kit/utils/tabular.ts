/**
 * Reading datasets in the browser: CSV and TSV text, pasted tables and
 * `.xlsx` workbooks become columns and rows, with a short card describing
 * them so they can be matched to what the writer types without an LLM.
 */
import { Cell } from '../types';

export interface Table {
  columns: string[];
  rows: Cell[][];
}

export const MAX_ROWS = 5000;
export const MAX_COLUMNS = 60;

const NUMBER = /^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;

/** "1,234.5" becomes a number; "$12", "45%" and dates stay as written. */
export const toCell = (raw: string): Cell => {
  const text = raw.trim();
  if (!text) {
    return null;
  }
  if (NUMBER.test(text)) {
    const value = Number(text.replace(/,/g, ''));
    // Keep identifiers with leading zeros and huge numbers as text
    if (
      Number.isFinite(value) &&
      Math.abs(value) < 1e15 &&
      !/^[-+]?0\d/.test(text)
    ) {
      return value;
    }
  }
  return text;
};

/** The delimiter of a delimited text: the one splitting its first lines best. */
export const detectDelimiter = (text: string): string => {
  const lines = text.split(/\r?\n/).filter(Boolean).slice(0, 10);
  let best = ',';
  let bestScore = 0;
  for (const delimiter of ['\t', ',', ';', '|']) {
    const counts = lines.map((line) => line.split(delimiter).length - 1);
    const min = Math.min(...counts);
    // A real delimiter is on every line
    const score = min > 0 ? min * (delimiter === '\t' ? 1.5 : 1) : 0;
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
};

/** Split delimited text into raw cells, honouring quotes. */
export const parseDelimited = (
  text: string,
  delimiter?: string,
): string[][] => {
  const separator = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && !cell) {
      quoted = true;
    } else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim()));
};

/** A grid of raw cells becomes a table: first row as header, values typed. */
export const gridToTable = (grid: string[][]): Table => {
  if (!grid.length) {
    return { columns: [], rows: [] };
  }
  const width = Math.min(
    MAX_COLUMNS,
    Math.max(...grid.map((row) => row.length)),
  );
  const [header, ...body] = grid;
  // A first row of numbers is data, not a header
  const hasHeader = header.some(
    (value) => value.trim() && typeof toCell(value) !== 'number',
  );
  const columns = Array.from({ length: width }, (_, index) =>
    hasHeader && header[index]?.trim()
      ? header[index].trim().slice(0, 200)
      : `Column ${index + 1}`,
  );
  const rows = (hasHeader ? body : grid)
    .slice(0, MAX_ROWS)
    .map((row) =>
      Array.from({ length: width }, (_, index) => toCell(row[index] ?? '')),
    );
  return { columns, rows };
};

export const parseTableText = (text: string): Table =>
  gridToTable(parseDelimited(text));

/** A table copied from a web page or a spreadsheet comes as HTML. */
export const parseHtmlTable = (html: string): Table | null => {
  const table = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector('table');
  if (!table) {
    return null;
  }
  const grid = Array.from(table.querySelectorAll('tr')).map((row) =>
    Array.from(row.querySelectorAll('th,td')).map(
      (cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    ),
  );
  const result = gridToTable(grid.filter((row) => row.some(Boolean)));
  return result.rows.length ? result : null;
};

const columnIndex = (reference: string) => {
  let index = 0;
  for (const letter of reference.replace(/\d+/g, '')) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
  }
  return index - 1;
};

/** Read the first sheet of an `.xlsx` workbook. */
export const parseXlsx = async (file: Blob): Promise<Table> => {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const parse = (xml: string) =>
    new DOMParser().parseFromString(xml, 'application/xml');
  const read = (path: string) => zip.file(path)?.async('string');

  const sharedXml = await read('xl/sharedStrings.xml');
  const shared = sharedXml
    ? Array.from(parse(sharedXml).getElementsByTagName('si')).map((entry) =>
        Array.from(entry.getElementsByTagName('t'))
          .map((node) => node.textContent ?? '')
          .join(''),
      )
    : [];

  const sheetPath =
    Object.keys(zip.files)
      .filter((path) => /^xl\/worksheets\/sheet\d+\.xml$/.test(path))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0] ??
    '';
  const sheetXml = await read(sheetPath);
  if (!sheetXml) {
    throw new Error('This workbook has no sheet.');
  }

  const grid: string[][] = [];
  for (const row of Array.from(parse(sheetXml).getElementsByTagName('row'))) {
    const cells: string[] = [];
    Array.from(row.getElementsByTagName('c')).forEach((cell, position) => {
      const reference = cell.getAttribute('r');
      const index = reference ? columnIndex(reference) : position;
      if (index < 0 || index >= MAX_COLUMNS) {
        return;
      }
      const type = cell.getAttribute('t');
      const value = cell.getElementsByTagName('v')[0]?.textContent ?? '';
      let text = value;
      if (type === 's') {
        text = shared[Number(value)] ?? '';
      } else if (type === 'inlineStr') {
        text = Array.from(cell.getElementsByTagName('t'))
          .map((node) => node.textContent ?? '')
          .join('');
      } else if (type === 'b') {
        text = value === '1' ? 'TRUE' : 'FALSE';
      }
      cells[index] = text;
    });
    grid.push(Array.from(cells, (value) => value ?? ''));
    if (grid.length > MAX_ROWS) {
      break;
    }
  }
  return gridToTable(grid.filter((row) => row.some((value) => value.trim())));
};

export const DATASET_FILE_ACCEPT =
  '.csv,.tsv,.txt,.xlsx,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const parseDatasetFile = async (file: File): Promise<Table> =>
  file.name.toLowerCase().endsWith('.xlsx')
    ? parseXlsx(file)
    : parseTableText(await file.text());

const YEAR = /\b(19|20)\d{2}\b/g;

/**
 * The card of a dataset: its size, its columns and the span of years it
 * covers. It is what the matcher reads, and what the writer sees in lists.
 */
export const describeTable = ({ columns, rows }: Table): string => {
  const years = new Set<number>();
  const collect = (value: Cell) => {
    for (const match of String(value ?? '').match(YEAR) ?? []) {
      years.add(Number(match));
    }
  };
  columns.forEach(collect);
  rows.slice(0, 500).forEach((row) => collect(row[0]));
  const span = years.size
    ? `, ${Math.min(...years)}${years.size > 1 ? `–${Math.max(...years)}` : ''}`
    : '';
  const shown = columns.slice(0, 8).join(', ');
  const more = columns.length > 8 ? `, +${columns.length - 8}` : '';
  return `${rows.length} rows${span}. Columns: ${shown}${more}.`;
};

export const formatCell = (value: Cell): string => {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    // Years and small integers as they are, the rest with separators
    return Number.isInteger(value) && Math.abs(value) < 10000
      ? String(value)
      : value.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  return value;
};

/** A table as delimited text, for prompts. */
export const tableToCsv = ({ columns, rows }: Table, maxRows = 400): string => {
  const escape = (value: Cell) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns, ...rows.slice(0, maxRows)].map((row) =>
    row.map(escape).join(','),
  );
  if (rows.length > maxRows) {
    lines.push(`… ${rows.length - maxRows} more rows`);
  }
  return lines.join('\n');
};
