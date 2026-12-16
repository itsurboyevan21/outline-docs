import { describe, expect, it } from 'vitest';

import { TrailEntry } from '../types';
import { checkFigures, extractFigures } from '../utils/factCheck';

describe('extractFigures', () => {
  it('keeps amounts, percentages, decimals and large counts', () => {
    expect(
      extractFigures(
        'In 2024, AWS made $107.6 billion, up 19%, with 1,500 customers and 3 regions; 12 teams; 4.5x.',
      ).map((figure) => figure.raw),
    ).toEqual(['$107.6 billion', '19%', '1,500', '4.5x']);
  });
});

describe('checkFigures', () => {
  const trail: TrailEntry[] = [
    {
      id: 't',
      block_ids: ['b1'],
      kind: 'dataset',
      ref: 'd',
      label: 'Cloud revenue',
      text: 'AWS — Revenue: 107.6; Growth: 19%',
    },
  ];
  const sources = [{ label: 'Filings', text: 'Azure,74.8\nGoogle Cloud,43.2' }];

  it('tells traced, found and unsourced figures apart', () => {
    const checked = checkFigures(
      [
        { id: 'b1', text: 'AWS made $107.6 billion, up 19%.' },
        {
          id: 'b2',
          text: 'Azure made about $75 billion. Oracle made $20.1 billion.',
        },
      ],
      trail,
      sources,
    );
    expect(
      checked.map(({ figure, status, source }) => [figure, status, source]),
    ).toEqual([
      ['$107.6 billion', 'traced', 'Cloud revenue'],
      ['19%', 'traced', 'Cloud revenue'],
      ['$75 billion', 'found', 'Filings'],
      ['$20.1 billion', 'unsourced', ''],
    ]);
    expect(checked[2].excerpt).toBe('Azure made about $75 billion.');
  });

  it('does not let a pulled block vouch for a figure it does not hold', () => {
    const [figure] = checkFigures(
      [{ id: 'b1', text: 'AWS made $999 billion.' }],
      trail,
      sources,
    );
    expect(figure.status).toBe('unsourced');
  });
});
