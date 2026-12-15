import { describe, expect, it } from 'vitest';

import { Chart, ShelfSource } from '../types';
import {
  buildKitItems,
  datasetItems,
  isKitItemId,
  kitItemRef,
} from '../utils/kitItems';

const source: ShelfSource = {
  id: 's1',
  document: null,
  kind: 'dataset',
  name: 'Cloud revenue',
  description: '2 rows.',
  source: 'Company filings',
  columns: ['Company', 'Revenue ($bn)', 'Growth'],
  rows: [
    ['AWS', 107.6, '19%'],
    ['Azure', 74.8, null],
  ],
  text: '',
  created_at: '',
  updated_at: '',
};

const chart = (overrides: Partial<Chart>): Chart => ({
  id: 'c1',
  document: 'doc',
  shelf_source: null,
  status: 'done',
  route: 'key',
  title: 'AWS leads',
  passage: 'Cloud is concentrated.',
  note: '',
  outline_item_id: '',
  outline_item_text: '',
  data: {},
  svg: '<svg/>',
  image_url: '/media/chart.png',
  missing_logos: [],
  error: '',
  created_at: '',
  updated_at: '',
  ...overrides,
});

describe('datasetItems', () => {
  it('offers the whole table of a small dataset, then each row with its source', () => {
    const items = datasetItems(source);
    expect(items.map((item) => item.id)).toEqual([
      'dataset:s1:table',
      'dataset:s1:0',
      'dataset:s1:1',
    ]);
    expect(items[1].text).toBe('AWS — Revenue ($bn): 107.6; Growth: 19%');
    expect(items[2].text).toBe('Azure — Revenue ($bn): 74.8');
    expect(items[1].context).toBe('Data · Cloud revenue');
    expect(JSON.stringify(items[1].blocks)).toContain('(Company filings)');
    expect(items[0].blocks[0].type).toBe('table');
  });

  it('offers nothing for research documents', () => {
    expect(datasetItems({ ...source, kind: 'document' })).toEqual([]);
  });
});

describe('buildKitItems', () => {
  it('lists finished charts first, and skips those not drawn', () => {
    const items = buildKitItems(
      [source],
      [chart({}), chart({ id: 'c2', status: 'pending', image_url: '' })],
      'doc',
    );
    expect(items[0].id).toBe('chart:c1');
    expect(items[0].kind).toBe('chart');
    expect(items).toHaveLength(4);
    expect(isKitItemId(items[0].id)).toBe(true);
    expect(isKitItemId('abc')).toBe(false);
    expect(kitItemRef('dataset:s1:0')).toBe('s1');
  });
});
