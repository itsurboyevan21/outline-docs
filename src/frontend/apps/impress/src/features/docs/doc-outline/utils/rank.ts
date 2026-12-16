import { OutlineItem } from '../types';

const STOPWORDS = new Set(
  `a about above after again against all am an and any are as at be because been
  before being below between both but by can could did do does doing down during
  each few for from further had has have having he her here hers him his how i if
  in into is it its itself just me more most my no nor not now of off on once only
  or other our ours out over own same she should so some such than that the their
  theirs them then there these they this those through to too under until up very
  was we were what when where which while who whom why will with would you your
  yours also may might must shall into onto via per vs`.split(/\s+/),
);

/** Lowercase words and numbers, stop words out, a light plural stemming. */
export const tokenize = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.%$]*/gu) || [])
    .map((token) => token.replace(/[.]+$/, ''))
    .filter((token) => token && !STOPWORDS.has(token))
    .map((token) =>
      token.length > 4 && token.endsWith('s') && !token.endsWith('ss')
        ? token.slice(0, -1)
        : token,
    );

interface IndexedItem {
  terms: Map<string, number>;
  length: number;
}

export interface LexicalIndex {
  docs: IndexedItem[];
  documentFrequency: Map<string, number>;
  averageLength: number;
}

/** Context (headings, parent bullets) counts half as much as the item itself. */
const CONTEXT_WEIGHT = 0.5;

export const buildLexicalIndex = (items: OutlineItem[]): LexicalIndex => {
  const documentFrequency = new Map<string, number>();
  const docs = items.map((item) => {
    const terms = new Map<string, number>();
    for (const token of tokenize(item.text)) {
      terms.set(token, (terms.get(token) || 0) + 1);
    }
    for (const token of tokenize(item.context)) {
      terms.set(token, (terms.get(token) || 0) + CONTEXT_WEIGHT);
    }
    for (const term of terms.keys()) {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    }
    let length = 0;
    terms.forEach((count) => (length += count));
    return { terms, length };
  });
  const averageLength =
    docs.reduce((sum, doc) => sum + doc.length, 0) / (docs.length || 1) || 1;

  return { docs, documentFrequency, averageLength };
};

/** Okapi BM25 score of each item for the query. */
export const bm25Scores = (index: LexicalIndex, query: string): number[] => {
  const k1 = 1.2;
  const b = 0.75;
  const total = index.docs.length;
  const queryTerms = [...new Set(tokenize(query))];

  return index.docs.map((doc) =>
    queryTerms.reduce((score, term) => {
      const frequency = doc.terms.get(term);
      if (!frequency) {
        return score;
      }
      const df = index.documentFrequency.get(term) || 0;
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
      const norm = k1 * (1 - b + (b * doc.length) / index.averageLength);
      return score + (idf * (frequency * (k1 + 1))) / (frequency + norm);
    }, 0),
  );
};

export const cosine = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
};

/** A point is rarely pulled twice: used items need a much better fit. */
const USED_SEMANTIC_PENALTY = 0.3;
const LEXICAL_BOOST = 0.12;
/** BM25 score of a match on two or three telling words. */
const STRONG_LEXICAL_MATCH = 5;
const USED_LEXICAL_FACTOR = 0.25;

/**
 * Text pulled from the outline sits in the draft, often right at the cursor:
 * left in the query, it would match itself and hide what the writer added.
 */
export const withoutPulledText = (
  query: string,
  items: OutlineItem[],
  used: Set<string>,
) =>
  items.reduce(
    (text, item) =>
      used.has(item.id) && item.text.length > 10
        ? text.split(item.text).join(' ')
        : text,
    query,
  );

export interface RankedItem {
  item: OutlineItem;
  score: number;
  used: boolean;
}

interface RankOptions {
  items: OutlineItem[];
  index: LexicalIndex;
  query: string;
  usedIds?: Iterable<string>;
  /** Embeddings of the items, in the same order, when the model is ready. */
  itemEmbeddings?: ArrayLike<number>[];
  queryEmbedding?: ArrayLike<number>;
  limit?: number;
}

/**
 * Rank the outline items against what the writer is typing.
 *
 * With embeddings, meaning drives the ranking and shared words break ties
 * (they catch names and numbers the small model blurs). Without them, BM25
 * alone. Used items stay pullable but sink below fresh ones of similar fit.
 * With no query at all, the outline order is kept, unused items first.
 */
export const rankItems = ({
  items,
  index,
  query,
  usedIds = [],
  itemEmbeddings,
  queryEmbedding,
  limit = 8,
}: RankOptions): RankedItem[] => {
  const used = new Set(usedIds);
  const lexical = bm25Scores(index, withoutPulledText(query, items, used));
  const maxLexical = Math.max(0, ...lexical);
  const hasSemantic =
    !!queryEmbedding &&
    !!itemEmbeddings &&
    itemEmbeddings.length === items.length &&
    !!query.trim();

  const ranked = items.map((item, position) => {
    const lexicalScore = maxLexical ? lexical[position] / maxLexical : 0;
    const isUsed = used.has(item.id);
    let score: number;

    if (hasSemantic) {
      // One shared common word must not outweigh meaning: the boost grows
      // with how strong the keyword match is, not only with its rank
      const strength = Math.min(1, lexical[position] / STRONG_LEXICAL_MATCH);
      score =
        cosine(queryEmbedding, itemEmbeddings[position]) +
        LEXICAL_BOOST * strength;
      if (isUsed) {
        score -= USED_SEMANTIC_PENALTY;
      }
    } else if (maxLexical) {
      score = lexicalScore * (isUsed ? USED_LEXICAL_FACTOR : 1);
    } else {
      // Nothing to match on: suggest the next unused points, in order
      score = (isUsed ? -1 : 0) - position / (items.length || 1);
    }

    return { item, score, used: isUsed };
  });

  return ranked.sort((a, b) => b.score - a.score).slice(0, limit);
};

/** Text the embedding model sees for an item. */
export const itemEmbeddingText = (item: OutlineItem) =>
  item.context ? `${item.text} (${item.context})` : item.text;
