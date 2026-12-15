import { describe, expect, it } from 'vitest';

import { ShelfSource } from '../types';
import {
  ChartError,
  buildChartPrompt,
  extractSvg,
  findLogo,
  parseChartNote,
  pickDataset,
  prepareSvg,
  withFontCss,
} from '../utils/chartPrompt';

const logos = [
  {
    name: 'Meta',
    aliases: ['Facebook'],
    light: 'data:image/png;base64,TElHSFQ=',
    dark: 'data:image/png;base64,REFSSw==',
  },
];

describe('extractSvg', () => {
  it('takes the drawing out of a chatty answer', () => {
    expect(
      extractSvg('Here you go:\n```svg\n<svg width="1"><g/></svg>\n```\nDone.'),
    ).toBe('<svg width="1"><g/></svg>');
  });

  it('reports why no chart was drawn', () => {
    expect(() => extractSvg('CANNOT: the dataset has no 2025 figures')).toThrow(
      new ChartError('the dataset has no 2025 figures'),
    );
    expect(() => extractSvg('Sorry!')).toThrow(ChartError);
  });
});

describe('prepareSvg', () => {
  it('removes scripts, handlers and outside references', () => {
    const { svg } = prepareSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onload="x()">
        <script>alert(1)</script>
        <foreignObject><div>hi</div></foreignObject>
        <image href="https://evil.example/pixel.png"/>
        <image href="data:image/svg+xml;base64,AAAA"/>
        <a href="javascript:alert(1)"><text>ok</text></a>
        <use href="https://evil.example/x.svg#a"/>
        <use href="#local"/>
        <rect onclick="x()" width="1" height="1"/>
      </svg>`,
      [],
    );
    expect(svg).not.toMatch(
      /script|foreignObject|evil|onload|onclick|javascript/,
    );
    expect(svg).not.toContain('data:image/svg');
    expect(svg).toContain('#local');
    expect(svg).toContain('<text>ok</text>');
  });

  it('embeds the logos of the bank and reports the missing ones', () => {
    const prepared = prepareSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 720">
        <title> Meta  pulls ahead </title>
        <image href="logo:facebook" width="10" height="10"/>
        <image href="logo:Meta" data-variant="dark" width="10" height="10"/>
        <image href="logo:Nvidia" width="10" height="10"/>
      </svg>`,
      logos,
    );
    expect(prepared.svg).toContain('TElHSFQ=');
    expect(prepared.svg).toContain('REFSSw==');
    expect(prepared.svg).not.toContain('logo:');
    expect(prepared.missingLogos).toEqual(['Nvidia']);
    expect(prepared.title).toBe('Meta pulls ahead');
    expect([prepared.width, prepared.height]).toEqual([1000, 720]);
  });

  it('lists the web fonts to embed, from known font hosts only', () => {
    const prepared = prepareSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><style>
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans&amp;display=swap');
        @import url("https://evil.example/font.css");
        text { font-family: 'DM Sans'; }
      </style></svg>`,
      [],
    );
    expect(prepared.fontStylesheets).toEqual([
      'https://fonts.googleapis.com/css2?family=DM+Sans&display=swap',
    ]);
    expect(prepared.svg).not.toContain('@import');
    expect(prepared.svg).toContain('font-family');
    expect(withFontCss(prepared.svg, '@font-face{}')).toMatch(
      /<svg[^>]*><style>@font-face\{\}<\/style>/,
    );
  });

  it('rejects what is not an SVG', () => {
    expect(() => prepareSvg('<html><body/></html>', [])).toThrow(ChartError);
    expect(() => prepareSvg('<svg><g></svg>', [])).toThrow(ChartError);
  });
});

describe('findLogo', () => {
  it('matches names and aliases whatever the case', () => {
    expect(findLogo(logos, ' FACEBOOK ')?.name).toBe('Meta');
    expect(findLogo(logos, 'Nvidia')).toBeUndefined();
  });
});

describe('buildChartPrompt', () => {
  it('hands over the skill, the passage, the data and the logo names', () => {
    const prompt = buildChartPrompt({
      skill: '# Leverage charts\nCream background',
      passage: 'Cloud growth is slowing.',
      outlinePoint: 'AWS grew 19%',
      note: 'bars',
      data: {
        name: 'Cloud',
        source: 'Filings',
        columns: ['Company', 'Growth'],
        rows: [['AWS', 19]],
      },
      logos,
    });
    expect(prompt).toContain('<chart_skill>\n# Leverage charts');
    expect(prompt).toContain('<passage>\nCloud growth is slowing.');
    expect(prompt).toContain('Source: Filings\nCompany,Growth\nAWS,19');
    expect(prompt).toContain('- Meta (also: Facebook)');
    expect(prompt).toContain('<writer_note>\nbars');
    expect(prompt).not.toContain('TElHSFQ=');
  });
});

describe('pickDataset', () => {
  const source = (
    id: string,
    name: string,
    columns: string[],
    document: string | null = null,
  ): ShelfSource => ({
    id,
    document,
    kind: 'dataset',
    name,
    description: '',
    source: '',
    columns,
    rows: [['AWS', 1]],
    text: '',
    created_at: '',
    updated_at: '',
  });

  it('picks the dataset sharing the most words with the passage', () => {
    const sources = [
      source('a', 'Streaming subscribers', ['Service', 'Subscribers']),
      source('b', 'Cloud revenue', ['Company', 'Revenue']),
    ];
    expect(pickDataset(sources, 'AWS cloud revenue keeps growing')?.id).toBe(
      'b',
    );
    expect(pickDataset(sources, 'Nothing in common here')).toBeUndefined();
  });

  it('prefers the shelf of the post on a tie', () => {
    const sources = [
      source('lib', 'Cloud revenue', ['Company']),
      source('post', 'Cloud revenue', ['Company'], 'doc-1'),
    ];
    expect(pickDataset(sources, 'cloud revenue', 'doc-1')?.id).toBe('post');
  });
});

describe('parseChartNote', () => {
  it('reads a line addressed to the chart maker', () => {
    expect(parseChartNote('chart: bars, 2020 onward')).toBe(
      'bars, 2020 onward',
    );
    expect(parseChartNote('Chart:')).toBe('');
    expect(parseChartNote('The chart: a story')).toBeNull();
  });
});
