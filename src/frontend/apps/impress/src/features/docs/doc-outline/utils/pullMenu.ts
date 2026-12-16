import { OutlineItem } from '../types';

import { RankedItem, tokenize } from './rank';

/** Typed in the draft, it opens the outline menu at the cursor. */
export const OUTLINE_TRIGGER = '+++';

/** Matches offered before the writer browses or types a filter. */
const TOP_MATCHES = 4;

export type PullMenuRow =
  | { type: 'item'; item: OutlineItem; used: boolean; best: boolean }
  | { type: 'section'; context: string; count: number; unused: number }
  | { type: 'back' }
  | { type: 'upload' };

interface PullMenuOptions {
  items: OutlineItem[];
  /** The items ranked against the typed filter, else against the paragraph. */
  ranked: RankedItem[];
  usedIds?: Iterable<string>;
  /** What the writer typed after the trigger. */
  typed: string;
  /** The section being browsed, `null` at the top of the menu. */
  scope: string | null;
}

/**
 * The rows of the outline menu, a two-level tree:
 * - at the top, the best matches for the paragraph, then the sections of the
 *   outline to browse when the match is not the one wanted;
 * - in a section, its points in the order of the outline;
 * - with a typed filter, the points matching it, whatever their section.
 */
export const buildPullMenuRows = ({
  items,
  ranked,
  usedIds = [],
  typed,
  scope,
}: PullMenuOptions): PullMenuRow[] => {
  if (!items.length) {
    return [{ type: 'upload' }];
  }
  const used = new Set(usedIds);
  const filter = typed.trim();

  // A typed filter is a search: points sharing a word with it, when any do
  const tokens = tokenize(filter);
  const sharesWord = (item: OutlineItem) => {
    const words = tokenize(`${item.text} ${item.context}`);
    return tokens.some((token) => words.some((word) => word.startsWith(token)));
  };

  if (scope !== null) {
    const inScope = items.filter((item) => item.context === scope);
    const matching = tokens.length ? inScope.filter(sharesWord) : inScope;
    return [
      { type: 'back' },
      ...(matching.length ? matching : inScope).map((item): PullMenuRow => ({
        type: 'item',
        item,
        used: used.has(item.id),
        best: false,
      })),
    ];
  }

  const toRow = ({ item, used: isUsed }: RankedItem, index: number) =>
    ({ type: 'item', item, used: isUsed, best: index === 0 }) as PullMenuRow;

  if (filter) {
    const matching = ranked.filter(({ item }) => sharesWord(item));
    return (matching.length ? matching : ranked).map(toRow);
  }

  const sections = new Map<string, { count: number; unused: number }>();
  for (const item of items) {
    const section = sections.get(item.context) ?? { count: 0, unused: 0 };
    section.count += 1;
    section.unused += used.has(item.id) ? 0 : 1;
    sections.set(item.context, section);
  }

  return [
    ...ranked.slice(0, TOP_MATCHES).map(toRow),
    ...(sections.size > 1
      ? [...sections].map(([context, { count, unused }]): PullMenuRow => ({
          type: 'section',
          context,
          count,
          unused,
        }))
      : []),
  ];
};

/**
 * The paragraph the writer is on, without the trigger and the filter typed
 * after it: they are commands, not prose to match the outline against.
 */
export const withoutTrigger = (text: string, typed: string) => {
  for (const tail of [OUTLINE_TRIGGER + typed, typed]) {
    if (tail && text.endsWith(tail)) {
      return text.slice(0, -tail.length).trimEnd();
    }
  }
  return text;
};
