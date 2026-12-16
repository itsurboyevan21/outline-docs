/**
 * Trace the figures of a draft back to the writer's sources.
 *
 * A figure is "traced" when the block it sits in was pulled from a source
 * holding it, "found" when a source holds it but the block was typed by hand,
 * and "unsourced" when no source of the writer holds it.
 */
import { TrailEntry } from '../types';

const FIGURE =
  /([$€£]\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s?(?:%|percent|bn|billion|mn|million|trillion|k|x)\b|%)?/gi;

export interface Figure {
  /** As written in the draft. */
  raw: string;
  value: number;
  /** Digits after the decimal point, as written. */
  decimals: number;
}

const isYear = (value: number, raw: string) =>
  Number.isInteger(value) &&
  value >= 1900 &&
  value <= 2100 &&
  /^\d{4}$/.test(raw);

/**
 * The figures of a text: amounts, percentages, decimals and large counts.
 * Bare years and small plain integers ("3 reasons") are left out.
 */
export const extractFigures = (text: string): Figure[] => {
  const figures: Figure[] = [];
  for (const match of text.matchAll(FIGURE)) {
    const [raw, currency, integer, fraction, unit] = match;
    const value = Number(`${integer.replace(/,/g, '')}${fraction ?? ''}`);
    if (!Number.isFinite(value)) {
      continue;
    }
    const plain = !currency && !unit && !fraction;
    if (plain && (value < 100 || isYear(value, raw.trim()))) {
      continue;
    }
    figures.push({
      raw: raw.trim(),
      value,
      decimals: fraction ? fraction.length - 1 : 0,
    });
  }
  return figures;
};

/** Every number of a source text, whatever its size. */
export const numbersOf = (text: string): number[] =>
  (text.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? []).map((raw) =>
    Number(raw.replace(/,/g, '')),
  );

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/**
 * A source backs a figure when it holds the same number, or one the writer
 * rounded: "129" in the draft is backed by 128.7 in the data.
 */
export const backs = (numbers: number[], figure: Figure) =>
  numbers.some(
    (number) =>
      number === figure.value ||
      Math.abs(number - figure.value) < 1e-9 ||
      round(number, figure.decimals) === figure.value,
  );

export interface DraftBlock {
  id: string;
  text: string;
}

export interface CheckSource {
  label: string;
  text: string;
}

export type FigureStatus = 'traced' | 'found' | 'unsourced';

export interface CheckedFigure {
  blockId: string;
  figure: string;
  /** The sentence around the figure. */
  excerpt: string;
  status: FigureStatus;
  /** Where it was found. */
  source: string;
}

const excerptAround = (text: string, raw: string) => {
  const at = text.indexOf(raw);
  const start = Math.max(0, text.lastIndexOf('.', at - 1) + 1);
  const end = text.indexOf('.', at + raw.length);
  return text
    .slice(start, end < 0 ? text.length : end + 1)
    .trim()
    .slice(0, 220);
};

export const checkFigures = (
  blocks: DraftBlock[],
  trail: TrailEntry[],
  sources: CheckSource[],
): CheckedFigure[] => {
  const sourceNumbers = sources.map((source) => ({
    label: source.label,
    numbers: numbersOf(source.text),
  }));
  const entriesByBlock = new Map<
    string,
    { label: string; numbers: number[] }[]
  >();
  for (const entry of trail) {
    const numbers = numbersOf(entry.text);
    for (const blockId of entry.block_ids) {
      const entries = entriesByBlock.get(blockId) ?? [];
      entries.push({ label: entry.label, numbers });
      entriesByBlock.set(blockId, entries);
    }
  }

  const checked: CheckedFigure[] = [];
  for (const block of blocks) {
    const seen = new Set<string>();
    for (const figure of extractFigures(block.text)) {
      if (seen.has(figure.raw)) {
        continue;
      }
      seen.add(figure.raw);
      const traced = entriesByBlock
        .get(block.id)
        ?.find((entry) => backs(entry.numbers, figure));
      const found = traced
        ? undefined
        : sourceNumbers.find((source) => backs(source.numbers, figure));
      checked.push({
        blockId: block.id,
        figure: figure.raw,
        excerpt: excerptAround(block.text, figure.raw),
        status: traced ? 'traced' : found ? 'found' : 'unsourced',
        source: traced?.label ?? found?.label ?? '',
      });
    }
  }
  return checked;
};
