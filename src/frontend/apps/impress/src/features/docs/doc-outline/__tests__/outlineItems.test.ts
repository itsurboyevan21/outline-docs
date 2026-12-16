import { describe, expect, it } from 'vitest';

import { OutlineBlock } from '../types';
import {
  blocksToOutlineItems,
  classifyItem,
  inlineText,
} from '../utils/outlineItems';

const text = (value: string) => [{ type: 'text', text: value, styles: {} }];

const outline: OutlineBlock[] = [
  { id: 'h1', type: 'heading', props: { level: 1 }, content: text('AI capex') },
  {
    id: 'b1',
    type: 'bulletListItem',
    content: text('Argument: hyperscalers are overbuilding'),
    children: [
      {
        id: 'b2',
        type: 'bulletListItem',
        content: text('Microsoft spent $80B on capex in 2025'),
      },
      {
        id: 'img',
        type: 'image',
        props: { url: 'https://example.com/capex.png', caption: '' },
      },
    ],
  },
  { id: 'h2', type: 'heading', props: { level: 2 }, content: text('Energy') },
  { id: 'empty', type: 'paragraph', content: [] },
  {
    id: 'p1',
    type: 'paragraph',
    content: text('Power is the real bottleneck for data centers'),
  },
  {
    id: 't1',
    type: 'table',
    content: {
      type: 'tableContent',
      rows: [
        { cells: [text('Year'), text('GW')] },
        { cells: [text('2030'), text('35')] },
      ],
    },
  },
];

describe('blocksToOutlineItems', () => {
  const items = blocksToOutlineItems(outline);

  it('makes one item per point, children included, headings excluded', () => {
    expect(items.map((item) => item.id)).toEqual([
      'b1',
      'b2',
      'img',
      'p1',
      't1',
    ]);
  });

  it('classifies data, charts and arguments', () => {
    expect(
      Object.fromEntries(items.map((item) => [item.id, item.kind])),
    ).toEqual({
      b1: 'argument',
      b2: 'data',
      img: 'chart',
      p1: 'argument',
      t1: 'data',
    });
  });

  it('keeps headings and parents as context', () => {
    const child = items.find((item) => item.id === 'b2');
    expect(child?.context).toBe('AI capex › Hyperscalers are overbuilding');
    expect(items.find((item) => item.id === 'p1')?.context).toBe(
      'AI capex › Energy',
    );
  });

  it('gives a chart the text written next to it as context', () => {
    expect(items.find((item) => item.id === 'img')?.context).toContain(
      'Microsoft spent $80B',
    );
  });

  it('turns bullets into paragraphs and strips the label', () => {
    const argument = items.find((item) => item.id === 'b1');
    expect(argument?.blocks).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hyperscalers are overbuilding', styles: {} },
        ],
      },
    ]);
    expect(argument?.blocks[0].children).toBeUndefined();
  });

  it('drops the label from the text used for matching', () => {
    expect(items.find((item) => item.id === 'b1')?.text).toBe(
      'Hyperscalers are overbuilding',
    );
  });

  it('reads table text', () => {
    expect(items.find((item) => item.id === 't1')?.text).toBe(
      'Year | GW 2030 | 35',
    );
  });
});

describe('classifyItem', () => {
  it.each([
    ['Revenue grew 40% last year', 'data'],
    ['Costs: €12 per user', 'data'],
    ['A 3x improvement in latency', 'data'],
    ['They shipped 1,200 units', 'data'],
    ['In 2024 the market turned', 'argument'],
    ['Chart: adoption curve', 'chart'],
    ['Stat - the median founder is 45', 'data'],
    ['Remote work is here to stay', 'argument'],
  ])('%s → %s', (value, kind) => {
    expect(classifyItem({ type: 'paragraph' }, value)).toBe(kind);
  });
});

describe('inlineText', () => {
  it('reads links and nested content', () => {
    expect(
      inlineText([
        { type: 'text', text: 'See ' },
        { type: 'link', href: 'x', content: [{ type: 'text', text: 'this' }] },
      ]),
    ).toBe('See this');
  });
});
