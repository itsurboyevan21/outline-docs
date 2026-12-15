/**
 * The shelf and the chart library as pullable points: typing `+++` reaches
 * dataset figures and past charts the same way it reaches the outline.
 */
import { OutlineBlock, OutlineItem } from '@/docs/doc-outline/types';

import { Chart, ShelfSource } from '../types';

import { formatCell } from './tabular';

export const DATASET_PREFIX = 'dataset:';
export const CHART_PREFIX = 'chart:';

/** Rows of a dataset offered one by one. Larger tables are charted, not quoted. */
const MAX_ROW_ITEMS = 120;
/** Rows of a dataset inserted as a whole table. */
const MAX_TABLE_ROWS = 15;
const MAX_KIT_ITEMS = 800;

const text = (value: string, styles: Record<string, boolean> = {}) => ({
  type: 'text',
  text: value,
  styles,
});

const cite = (source: ShelfSource) => source.source || source.name;

/** "AWS — Revenue 2025 ($bn): 128.7; Growth: 19%" */
export const rowSentence = (
  source: ShelfSource,
  row: ShelfSource['rows'][0],
) => {
  const [first, ...rest] = row;
  const pairs = rest
    .map((value, index) =>
      value === null || value === ''
        ? ''
        : `${source.columns[index + 1] ?? ''}: ${formatCell(value)}`,
    )
    .filter(Boolean);
  const label = formatCell(first);
  if (!pairs.length) {
    return `${source.columns[0] ?? ''}: ${label}`;
  }
  return `${label} — ${pairs.join('; ')}`;
};

const tableBlock = (source: ShelfSource): OutlineBlock => ({
  type: 'table',
  content: {
    type: 'tableContent',
    rows: [source.columns, ...source.rows.slice(0, MAX_TABLE_ROWS)].map(
      (row, index) => ({
        cells: source.columns.map((_, column) => [
          text(
            index === 0 ? String(row[column] ?? '') : formatCell(row[column]),
            index === 0 ? { bold: true } : {},
          ),
        ]),
      }),
    ),
  },
});

const sourceLine = (source: ShelfSource): OutlineBlock => ({
  type: 'paragraph',
  content: [text(`Source: ${cite(source)}`, { italic: true })],
});

export const datasetItems = (source: ShelfSource): OutlineItem[] => {
  if (source.kind !== 'dataset' || !source.rows.length) {
    return [];
  }
  const context = `Data · ${source.name}`;
  const items: OutlineItem[] = [];

  if (source.rows.length <= MAX_TABLE_ROWS) {
    items.push({
      id: `${DATASET_PREFIX}${source.id}:table`,
      kind: 'data',
      text: `${source.name} (whole table). ${source.description}`,
      context,
      blocks: [tableBlock(source), sourceLine(source)],
    });
  }

  source.rows.slice(0, MAX_ROW_ITEMS).forEach((row, index) => {
    const sentence = rowSentence(source, row);
    items.push({
      id: `${DATASET_PREFIX}${source.id}:${index}`,
      kind: 'data',
      text: sentence,
      context,
      blocks: [
        {
          type: 'paragraph',
          content: [
            text(sentence),
            text(` (${cite(source)})`, { italic: true }),
          ],
        },
      ],
    });
  });
  return items;
};

export const chartItem = (chart: Chart): OutlineItem | null =>
  chart.status === 'done' && chart.image_url
    ? {
        id: `${CHART_PREFIX}${chart.id}`,
        kind: 'chart',
        text: [chart.title, chart.passage].filter(Boolean).join('. '),
        context: 'Chart library',
        blocks: [
          {
            type: 'image',
            props: {
              url: chart.image_url,
              caption: chart.title,
              name: chart.title || 'chart',
              showPreview: true,
            },
          },
        ],
      }
    : null;

/** Everything of the kit `+++` can pull, the post's own sources first. */
export const buildKitItems = (
  sources: ShelfSource[] = [],
  charts: Chart[] = [],
  docId?: string,
): OutlineItem[] => {
  const ownFirst = <T extends { document: string | null }>(list: T[]) => [
    ...list.filter((entry) => entry.document === docId),
    ...list.filter((entry) => entry.document !== docId),
  ];
  return [
    ...ownFirst(charts)
      .map(chartItem)
      .filter((item): item is OutlineItem => !!item),
    ...ownFirst(sources).flatMap(datasetItems),
  ].slice(0, MAX_KIT_ITEMS);
};

export const isKitItemId = (id: string) =>
  id.startsWith(DATASET_PREFIX) || id.startsWith(CHART_PREFIX);

/** The dataset or chart id behind a kit item id. */
export const kitItemRef = (id: string) => id.split(':')[1] ?? '';
