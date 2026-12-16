import { describe, expect, it } from 'vitest';

import { OutlineItem } from '../types';
import { buildPullMenuRows, withoutTrigger } from '../utils/pullMenu';

const item = (id: string, text: string, context: string): OutlineItem => ({
  id,
  kind: 'argument',
  text,
  context,
  blocks: [],
});

const items = [
  item('a', 'Netflix added 41 million subscribers', 'Growth'),
  item('b', 'Disney lost subscribers in India', 'Growth'),
  item('c', 'Ad tiers raise prices quietly', 'Pricing'),
];
const ranked = [...items]
  .reverse()
  .map((it) => ({ item: it, score: 1, used: false }));

describe('buildPullMenuRows', () => {
  it('offers the upload when there is no outline', () => {
    expect(
      buildPullMenuRows({ items: [], ranked: [], typed: '', scope: null }),
    ).toEqual([{ type: 'upload' }]);
  });

  it('leads with the best match, then lists the sections', () => {
    const rows = buildPullMenuRows({
      items,
      ranked,
      usedIds: ['a'],
      typed: '',
      scope: null,
    });
    expect(rows[0]).toMatchObject({ type: 'item', best: true });
    expect(rows[0].type === 'item' && rows[0].item.id).toBe('c');
    expect(rows.filter((row) => row.type === 'section')).toEqual([
      { type: 'section', context: 'Growth', count: 2, unused: 1 },
      { type: 'section', context: 'Pricing', count: 1, unused: 1 },
    ]);
  });

  it('shows only matches while a filter is typed', () => {
    const rows = buildPullMenuRows({
      items,
      ranked: ranked.slice(0, 1),
      typed: 'ad tiers',
      scope: null,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe('item');
  });

  it('lists a section in outline order behind a way back', () => {
    const rows = buildPullMenuRows({
      items,
      ranked,
      typed: '',
      scope: 'Growth',
    });
    expect(
      rows.map((row) => (row.type === 'item' ? row.item.id : row.type)),
    ).toEqual(['back', 'a', 'b']);
  });

  it('filters inside a section', () => {
    const rows = buildPullMenuRows({
      items,
      ranked,
      typed: 'disney',
      scope: 'Growth',
    });
    expect(
      rows.map((row) => (row.type === 'item' ? row.item.id : row.type)),
    ).toEqual(['back', 'b']);
  });
});

describe('withoutTrigger', () => {
  it('drops the trigger and the filter from the paragraph', () => {
    expect(withoutTrigger('Prices keep rising. +++ad', 'ad')).toBe(
      'Prices keep rising.',
    );
    expect(withoutTrigger('Prices keep rising.+++', '')).toBe(
      'Prices keep rising.',
    );
    expect(withoutTrigger('Prices keep rising.', '')).toBe(
      'Prices keep rising.',
    );
  });
});
