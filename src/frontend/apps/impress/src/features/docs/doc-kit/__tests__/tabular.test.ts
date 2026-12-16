import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import {
  describeTable,
  detectDelimiter,
  parseDelimited,
  parseHtmlTable,
  parseTableText,
  parseXlsx,
  tableToCsv,
  toCell,
} from '../utils/tabular';

describe('toCell', () => {
  it('types plain numbers and keeps the rest as written', () => {
    expect(toCell('1,234.5')).toBe(1234.5);
    expect(toCell(' 42 ')).toBe(42);
    expect(toCell('-3.2')).toBe(-3.2);
    expect(toCell('45%')).toBe('45%');
    expect(toCell('$12')).toBe('$12');
    expect(toCell('007')).toBe('007');
    expect(toCell('1,23')).toBe('1,23');
    expect(toCell('')).toBeNull();
  });
});

describe('parseDelimited', () => {
  it('honours quotes, escaped quotes and line breaks in cells', () => {
    expect(
      parseDelimited('name,note\r\n"Doe, Jane","said ""hi""\nthen left"\n'),
    ).toEqual([
      ['name', 'note'],
      ['Doe, Jane', 'said "hi"\nthen left'],
    ]);
  });

  it('detects tabs and semicolons', () => {
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(detectDelimiter('a;b\n1,5;2')).toBe(';');
    expect(detectDelimiter('a,b\n1,2')).toBe(',');
  });
});

describe('parseTableText', () => {
  it('reads a header, types the values and pads short rows', () => {
    expect(parseTableText('Company,Revenue\nAWS,"128,700"\nAzure\n')).toEqual({
      columns: ['Company', 'Revenue'],
      rows: [
        ['AWS', 128700],
        ['Azure', null],
      ],
    });
  });

  it('names the columns when the first row is data', () => {
    expect(parseTableText('2020,1\n2021,2').columns).toEqual([
      'Column 1',
      'Column 2',
    ]);
  });
});

describe('parseHtmlTable', () => {
  it('reads a table copied from a page', () => {
    expect(
      parseHtmlTable(
        '<meta><table><tr><th>Year</th><th>Users</th></tr><tr><td>2024</td><td>1,000</td></tr></table>',
      ),
    ).toEqual({ columns: ['Year', 'Users'], rows: [[2024, 1000]] });
    expect(parseHtmlTable('<p>no table</p>')).toBeNull();
  });
});

describe('parseXlsx', () => {
  it('reads shared strings, numbers and sparse cells of the first sheet', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/sharedStrings.xml',
      '<sst><si><t>Company</t></si><si><t>Revenue</t></si><si><r><t>A</t></r><r><t>WS</t></r></si></sst>',
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>128.7</v></c></row>
        <row r="3"><c r="B3"><v>105</v></c></row>
      </sheetData></worksheet>`,
    );
    const file = await zip.generateAsync({ type: 'blob' });

    expect(await parseXlsx(file)).toEqual({
      columns: ['Company', 'Revenue'],
      rows: [
        ['AWS', 128.7],
        [null, 105],
      ],
    });
  });
});

describe('describeTable and tableToCsv', () => {
  const table = {
    columns: ['Year', 'Cloud revenue, $bn'],
    rows: [
      [2019, 35],
      [2024, 107.6],
    ],
  };

  it('writes the card of a dataset', () => {
    expect(describeTable(table)).toBe(
      '2 rows, 2019–2024. Columns: Year, Cloud revenue, $bn.',
    );
  });

  it('writes delimited text, cut to a number of rows', () => {
    expect(tableToCsv(table, 1)).toBe(
      'Year,"Cloud revenue, $bn"\n2019,35\n… 1 more rows',
    );
  });
});
