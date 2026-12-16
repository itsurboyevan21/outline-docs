/**
 * What is handed to the writer's own chart maker, and how its answer is read.
 *
 * The editor has no chart styling of its own: the look comes entirely from
 * the writer's skill. The editor only fixes the envelope (one standalone SVG)
 * so the drawing can be placed in the draft as an image.
 */
import { tokenize } from '@/docs/doc-outline/utils/rank';

import { ChartData, Logo, ShelfSource } from '../types';

import { tableToCsv } from './tabular';

export const CHART_SYSTEM_PROMPT = `You make one chart for a writer, in the middle of their draft. They do not stop writing to brief you: you get the passage they are on, the point of their outline it comes from when there is one, and a dataset of theirs.

Choose the chart that makes the argument of the passage visible at a glance, and draw it from the dataset. Use only figures present in the dataset: never estimate, extend or invent a value. When the data cannot support the argument, answer with one line starting with "CANNOT:" that says what is missing.

The writer's chart skill, when given, decides everything about the look: colours, fonts, layout, sizes, title conventions, logo placement. Follow it exactly. Where it describes an HTML page or a file to save, apply the same design to the SVG instead.

Envelope, fixed by the editor:
- Answer with a single standalone <svg> element and nothing else: no prose, no code fence.
- Give it width, height and viewBox attributes, at the size the skill asks for (1000 by 720 when it says nothing).
- Everything is inside the SVG: background as a <rect>, text as <text>. No <script>, no <foreignObject>, no external images.
- Fonts: declare the web fonts the skill names with a <style>@import url(...);</style> inside the SVG. The editor embeds them.
- Logos: only those of the logo bank listed below, as <image href="logo:NAME" x y width height preserveAspectRatio="xMidYMid meet"/> with NAME exactly as listed. The editor embeds the image. Never draw or invent a logo that is not listed.
- Put a <title> as the first child of the SVG: the headline of the chart, as plain text.
- Name the source of the data in the chart as the skill asks, else in small text at the bottom.`;

export interface ChartPromptInput {
  skill: string;
  passage: string;
  outlinePoint?: string;
  note?: string;
  data?: ChartData;
  logos: Pick<Logo, 'name' | 'aliases'>[];
  /** The drawing being redone, when the writer asked for a change. */
  previousSvg?: string;
}

const tag = (name: string, body: string) => `<${name}>\n${body}\n</${name}>`;

export const buildChartPrompt = ({
  skill,
  passage,
  outlinePoint,
  note,
  data,
  logos,
  previousSvg,
}: ChartPromptInput): string =>
  [
    tag(
      'chart_skill',
      skill.trim() || '(none: use a clean, minimal, publication-ready design)',
    ),
    tag('passage', passage.trim() || '(the writer has not written it yet)'),
    outlinePoint?.trim() ? tag('outline_point', outlinePoint.trim()) : '',
    data?.rows?.length
      ? tag(
          'dataset',
          [
            data.name ? `Name: ${data.name}` : '',
            data.source ? `Source: ${data.source}` : '',
            tableToCsv({ columns: data.columns ?? [], rows: data.rows }),
          ]
            .filter(Boolean)
            .join('\n'),
        )
      : tag(
          'dataset',
          '(none matched: only chart figures stated in the passage or the outline point)',
        ),
    tag(
      'logo_bank',
      logos.length
        ? logos
            .map(
              (logo) =>
                `- ${logo.name}${logo.aliases.length ? ` (also: ${logo.aliases.join(', ')})` : ''}`,
            )
            .join('\n')
        : '(empty: use no logo)',
    ),
    previousSvg ? tag('previous_chart', previousSvg) : '',
    note?.trim()
      ? tag(
          'writer_note',
          `${note.trim()}${previousSvg ? '\n(Redo the previous chart with this change.)' : ''}`,
        )
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

export class ChartError extends Error {}

/** The SVG of an answer, or an error carrying what the chart maker said. */
export const extractSvg = (answer: string): string => {
  const cannot = answer.match(/^\s*CANNOT:\s*(.+)$/m);
  const start = answer.search(/<svg[\s>]/i);
  const end = answer.toLowerCase().lastIndexOf('</svg>');
  if (start < 0 || end < start) {
    throw new ChartError(
      cannot ? cannot[1].trim() : 'The chart maker did not return a drawing.',
    );
  }
  return answer.slice(start, end + '</svg>'.length);
};

const FORBIDDEN_ELEMENTS = [
  'script',
  'foreignObject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
];

const hrefOf = (element: Element) =>
  element.getAttribute('href') ??
  element.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
  '';

export const findLogo = <T extends Pick<Logo, 'name' | 'aliases'>>(
  logos: T[],
  name: string,
): T | undefined => {
  const wanted = name.trim().toLowerCase();
  return logos.find((logo) =>
    [logo.name, ...logo.aliases].some(
      (known) => known.trim().toLowerCase() === wanted,
    ),
  );
};

export interface PreparedSvg {
  svg: string;
  title: string;
  width: number;
  height: number;
  /** Logos the drawing asked for that the bank does not hold. */
  missingLogos: string[];
  /** Stylesheets of web fonts the drawing imports. */
  fontStylesheets: string[];
}

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.bunny.net'];

/**
 * Make a drawing safe and self-contained: scripts and outside references are
 * removed, `logo:NAME` images get the image of the logo bank, and the web
 * fonts it imports are listed to be embedded.
 */
export const prepareSvg = (
  raw: string,
  logos: Pick<Logo, 'name' | 'aliases' | 'light' | 'dark'>[],
): PreparedSvg => {
  const parsed = new DOMParser().parseFromString(raw, 'image/svg+xml');
  const root = parsed.documentElement;
  if (
    root.nodeName.toLowerCase() !== 'svg' ||
    parsed.getElementsByTagName('parsererror').length
  ) {
    throw new ChartError('The drawing is not a valid SVG.');
  }
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  for (const name of FORBIDDEN_ELEMENTS) {
    Array.from(parsed.getElementsByTagName(name)).forEach((node) =>
      node.remove(),
    );
  }

  const missingLogos = new Set<string>();
  for (const element of Array.from(parsed.getElementsByTagName('*'))) {
    for (const attribute of Array.from(element.attributes)) {
      const value = attribute.value.trim().toLowerCase();
      if (
        attribute.name.toLowerCase().startsWith('on') ||
        value.startsWith('javascript:')
      ) {
        element.removeAttribute(attribute.name);
      }
    }

    const tagName = element.tagName.toLowerCase();
    if (tagName !== 'image' && tagName !== 'use' && tagName !== 'a') {
      continue;
    }
    const href = hrefOf(element);
    element.removeAttribute('xlink:href');
    if (tagName === 'a') {
      element.removeAttribute('href');
      continue;
    }
    if (tagName === 'use') {
      // Only references to the drawing itself
      if (href.startsWith('#')) {
        element.setAttribute('href', href);
      } else {
        element.remove();
      }
      continue;
    }
    if (href.toLowerCase().startsWith('logo:')) {
      const name = href.slice('logo:'.length).trim();
      const logo = findLogo(logos, decodeURIComponent(name));
      const variant = element.getAttribute('data-variant');
      const image =
        logo &&
        (variant === 'dark'
          ? logo.dark || logo.light
          : logo.light || logo.dark);
      if (image) {
        element.setAttribute('href', image);
      } else {
        missingLogos.add(decodeURIComponent(name));
        element.remove();
      }
    } else if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(href)) {
      // No image fetched from elsewhere, no nested SVG
      element.remove();
    }
  }

  const fontStylesheets = new Set<string>();
  for (const style of Array.from(parsed.getElementsByTagName('style'))) {
    style.textContent = (style.textContent ?? '').replace(
      /@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?[^;]*;/gi,
      (_, url: string) => {
        try {
          const target = new URL(url.replace(/&amp;/g, '&'));
          if (
            target.protocol === 'https:' &&
            FONT_HOSTS.includes(target.host)
          ) {
            fontStylesheets.add(target.toString());
          }
        } catch {
          // Not a URL: dropped with the import
        }
        return '';
      },
    );
  }

  const viewBox = (root.getAttribute('viewBox') ?? '')
    .split(/[\s,]+/)
    .map(Number);
  const size = (attribute: string, fallback: number) => {
    const value = parseFloat(root.getAttribute(attribute) ?? '');
    return Number.isFinite(value) && value > 0 ? value : fallback;
  };
  const width = size('width', viewBox[2] > 0 ? viewBox[2] : 1000);
  const height = size('height', viewBox[3] > 0 ? viewBox[3] : 720);
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  if (!root.getAttribute('viewBox')) {
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }

  const title =
    Array.from(root.children)
      .find((child) => child.tagName.toLowerCase() === 'title')
      ?.textContent?.replace(/\s+/g, ' ')
      .trim() ?? '';

  return {
    svg: new XMLSerializer().serializeToString(root),
    title: title.slice(0, 250),
    width,
    height,
    missingLogos: [...missingLogos],
    fontStylesheets: [...fontStylesheets],
  };
};

/** Add `@font-face` rules to a prepared drawing. */
export const withFontCss = (svg: string, css: string): string =>
  css
    ? svg.replace(/(<svg[^>]*>)/i, (open) => `${open}<style>${css}</style>`)
    : svg;

/**
 * The dataset that best backs a passage: shared words between the passage
 * (and its outline point) and the name, description, columns and first
 * column of each dataset. The post's own shelf wins ties over the library.
 */
export const pickDataset = (
  sources: ShelfSource[],
  query: string,
  docId?: string,
): ShelfSource | undefined => {
  const words = new Set(tokenize(query));
  let best: ShelfSource | undefined;
  let bestScore = 0;
  for (const source of sources) {
    if (source.kind !== 'dataset' || !source.rows.length) {
      continue;
    }
    const weighted: [string, number][] = [
      [source.name, 3],
      [source.description, 1],
      [source.columns.join(' '), 2],
      [
        source.rows
          .slice(0, 300)
          .map((row) => (typeof row[0] === 'string' ? row[0] : ''))
          .join(' '),
        1,
      ],
    ];
    let score = 0;
    for (const [value, weight] of weighted) {
      const seen = new Set(tokenize(value));
      seen.forEach((token) => {
        if (words.has(token)) {
          score += weight;
        }
      });
    }
    if (score && source.document === docId) {
      score += 0.5;
    }
    if (score > bestScore) {
      best = source;
      bestScore = score;
    }
  }
  return best;
};

const NOTE_LINE = /^\s*chart\s*:\s*(.*)$/i;

/**
 * A line starting with "chart:" is a note to the chart maker, not prose:
 * "chart: bars, 2020 onward".
 */
export const parseChartNote = (line: string): string | null => {
  const match = line.match(NOTE_LINE);
  return match ? match[1].trim() : null;
};
