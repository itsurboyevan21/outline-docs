/** Ask the writer's own LLM for a first outline from their research shelf. */
import { ShelfSource } from '../types';

import { tableToCsv } from './tabular';

export const RESEARCH_OUTLINE_SYSTEM = `You turn a writer's research into a first outline for one post. The writer edits it, then hides it and writes from scratch, pulling points from it as they go. So each point must stand on its own.

Write Markdown:
- "## " headings for the sections of the argument, in the order it should unfold.
- Under each, one bullet per point, each starting with its kind: "Argument:" for a claim in one or two sentences, "Data:" for one figure with its unit, period and source, "Chart:" for a chart worth making, naming the dataset it draws on.
- Take every figure from the research as it is written there. Never invent, estimate or round a number, and never add a fact the research does not hold.
- Prefer few strong points over coverage: what would a sharp reader remember?

Answer with the outline only.`;

const MAX_DOCUMENT_CHARS = 60_000;
const MAX_TOTAL_CHARS = 300_000;

export const buildResearchPrompt = (
  sources: ShelfSource[],
  angle: string,
): string => {
  let budget = MAX_TOTAL_CHARS;
  const parts: string[] = [];
  for (const source of sources) {
    const body =
      source.kind === 'dataset'
        ? tableToCsv(source, 150)
        : source.text.slice(0, MAX_DOCUMENT_CHARS);
    const part = [
      `<source name="${source.name.replace(/"/g, "'")}" kind="${source.kind}">`,
      source.source ? `Cite as: ${source.source}` : '',
      source.description,
      body,
      '</source>',
    ]
      .filter(Boolean)
      .join('\n');
    if (part.length > budget) {
      break;
    }
    budget -= part.length;
    parts.push(part);
  }
  return [
    `<angle>\n${angle.trim() || '(not given: find the strongest argument the research supports)'}\n</angle>`,
    ...parts,
  ].join('\n\n');
};
