import { describe, expect, it } from 'vitest';

import { OutlineItem } from '../types';
import { buildLexicalIndex, rankItems, tokenize } from '../utils/rank';

const item = (id: string, text: string, context = ''): OutlineItem => ({
  id,
  kind: 'argument',
  text,
  context,
  blocks: [],
});

const items = [
  item('capex', 'Microsoft spent $80B on capex in 2025', 'AI infrastructure'),
  item('power', 'Power is the real bottleneck for data centers', 'Energy'),
  item('talent', 'Researchers command record salaries', 'Talent war'),
  item('chips', 'Nvidia holds most of the accelerator market', 'Chips'),
];
const index = buildLexicalIndex(items);

describe('tokenize', () => {
  it('drops stop words and plural s, keeps numbers', () => {
    expect(tokenize('The data centers need $80B and 40% more power.')).toEqual([
      'data',
      'center',
      'need',
      '80b',
      '40%',
      'power',
    ]);
  });
});

describe('rankItems', () => {
  it('ranks by shared words without embeddings', () => {
    const [best] = rankItems({
      items,
      index,
      query: 'Grid power will limit how many data centers get built',
    });
    expect(best.item.id).toBe('power');
  });

  it('uses the section context', () => {
    const [best] = rankItems({ items, index, query: 'the talent war' });
    expect(best.item.id).toBe('talent');
  });

  it('ranks by meaning when embeddings are given', () => {
    // Fake 2D embeddings: the query points at "chips"
    const itemEmbeddings = [
      [1, 0],
      [0.9, 0.1],
      [0.8, 0.2],
      [0, 1],
    ];
    const [best] = rankItems({
      items,
      index,
      query: 'GPU supply is concentrated',
      itemEmbeddings,
      queryEmbedding: [0.05, 1],
    });
    expect(best.item.id).toBe('chips');
  });

  it('sinks used items below fresh ones', () => {
    const ranked = rankItems({
      items,
      index,
      query: 'power for data centers and the accelerator market',
      usedIds: ['power'],
    });
    expect(ranked[0].item.id).toBe('chips');
    expect(ranked.find((entry) => entry.item.id === 'power')?.used).toBe(true);
  });

  it('ignores pulled text sitting in the query', () => {
    const [best] = rankItems({
      items,
      index,
      query:
        'Power is the real bottleneck for data centers. Salaries for researchers keep rising.',
      usedIds: ['power'],
    });
    expect(best.item.id).toBe('talent');
  });

  it('suggests the next unused points in order with no query', () => {
    const ranked = rankItems({ items, index, query: '', usedIds: ['capex'] });
    expect(ranked.map((entry) => entry.item.id)).toEqual([
      'power',
      'talent',
      'chips',
      'capex',
    ]);
  });

  it('limits the results', () => {
    expect(rankItems({ items, index, query: 'x', limit: 2 })).toHaveLength(2);
  });
});
