import { describe, expect, it } from 'vitest';

import { HOW_EVAN_WRITES } from '../packages';
import {
  MAX_QUESTIONS,
  buildInterviewPrompt,
  buildInterviewSystem,
  parseInterviewAnswer,
} from '../utils/interview';
import { withFeature } from '../utils/profile';

const P = HOW_EVAN_WRITES;

describe('interview prompt', () => {
  it('tells the model which tools exist and which are on', () => {
    const system = buildInterviewSystem(
      withFeature(undefined, P, 'charts', false),
      'I write weekly.',
      { charts: ['Charts', 'The chart hotkey.'] },
    );

    expect(system).toContain(`Package "${P}" (on):`);
    expect(system).toContain('- "charts" (off): Charts. The chart hotkey.');
    // The logo bank needs the charts
    expect(system).toContain('- "logos" (off)');
    expect(system).toContain('- "pull" (on)');
    expect(system).toContain('I write weekly.');
  });

  it('starts, continues, then asks for the conclusion', () => {
    expect(buildInterviewPrompt([])).toContain('first question');

    const turns = [
      { from: 'interviewer' as const, text: 'What do you write?' },
      { from: 'writer' as const, text: 'Essays.' },
    ];
    const prompt = buildInterviewPrompt(turns);
    expect(prompt).toContain(
      'Interviewer: What do you write?\n\nWriter: Essays.',
    );
    expect(prompt).toContain('Continue');

    const long = Array.from({ length: MAX_QUESTIONS }, () => turns).flat();
    expect(buildInterviewPrompt(long)).toContain('Conclude now');
  });
});

describe('interview answer', () => {
  it('is a question while the model has not concluded', () => {
    expect(parseInterviewAnswer(' Where do your facts come from? ')).toEqual({
      message: 'Where do your facts come from?',
    });
  });

  it('reads the conclusion', () => {
    const answer = `Thank you, that is clear.

\`\`\`json
{
  "about": " I write essays from interviews. ",
  "proposals": [
    {
      "summary": "Turn charts off",
      "reason": "You never chart.",
      "switches": [{ "package": "${P}", "feature": "charts", "on": false }]
    },
    {
      "summary": "Turn the whole package off",
      "switches": [{ "package": "${P}", "on": false }]
    }
  ]
}
\`\`\``;

    expect(parseInterviewAnswer(answer)).toEqual({
      message: 'Thank you, that is clear.',
      result: {
        about: 'I write essays from interviews.',
        proposals: [
          {
            summary: 'Turn charts off',
            reason: 'You never chart.',
            switches: [{ package: P, feature: 'charts', on: false }],
            recipes: [],
          },
          {
            summary: 'Turn the whole package off',
            reason: '',
            switches: [{ package: P, feature: null, on: false }],
            recipes: [],
          },
        ],
      },
    });
  });

  it('leaves out what names a tool that does not exist', () => {
    const { result } = parseInterviewAnswer(
      JSON.stringify({
        about: 'x',
        proposals: [
          {
            summary: 'Invented',
            switches: [
              { package: P, feature: 'teleport', on: true },
              { package: 'other', feature: 'charts', on: false },
              { package: P, feature: 'check', on: 'no' },
            ],
          },
          {
            summary: '',
            switches: [{ package: P, feature: 'check', on: false }],
          },
          'not a proposal',
        ],
      }),
    );

    expect(result).toEqual({ about: 'x', proposals: [] });
  });

  it('reads proposed recipes, and only real ones', () => {
    const { result } = parseInterviewAnswer(
      JSON.stringify({
        about: 'x',
        proposals: [
          {
            summary: 'Add a TL;DR command',
            recipes: [
              { id: 'tldr', name: 'TL;DR', prompt: 'Sum it up.', code: 'x' },
              { id: 'Bad Id', name: 'No', prompt: 'p' },
            ],
          },
        ],
      }),
    );

    expect(result?.proposals).toEqual([
      {
        summary: 'Add a TL;DR command',
        reason: '',
        switches: [],
        recipes: [
          {
            action: 'add',
            recipe: {
              id: 'tldr',
              name: 'TL;DR',
              description: '',
              kind: 'ask',
              input: 'paragraph',
              source: null,
              prompt: 'Sum it up.',
              output: 'text',
            },
          },
        ],
      },
    ]);
  });

  it('accepts a conclusion with nothing to propose', () => {
    expect(
      parseInterviewAnswer(
        '```json\n{"about":"Fine as is.","proposals":[]}\n```',
      ).result,
    ).toEqual({ about: 'Fine as is.', proposals: [] });
  });

  it('keeps a broken conclusion as plain words', () => {
    const answer = '```json\n{"about": \n```';
    expect(parseInterviewAnswer(answer)).toEqual({ message: answer });
  });
});
