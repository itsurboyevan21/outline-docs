/**
 * The interview on the writer's own key: the model asks how they write, then
 * answers with a "how I write" text and the changes that follow from it.
 * It can only propose. Everything it suggests waits in the workshop.
 */
import { PACKAGES } from '../packages';
import {
  PackageManifest,
  ProposalInput,
  ProposedSwitch,
  WorkshopSettings,
} from '../types';

import { isFeatureOn, isPackageOn } from './profile';

export interface InterviewTurn {
  from: 'interviewer' | 'writer';
  text: string;
}

export interface InterviewResult {
  about: string;
  proposals: ProposalInput[];
}

/** Past this many answers the model is told to conclude. */
export const MAX_QUESTIONS = 8;

type FeatureTexts = Record<string, [string, string] | undefined>;

export const buildInterviewSystem = (
  settings: WorkshopSettings | undefined,
  about: string,
  texts: FeatureTexts,
  packages: PackageManifest[] = PACKAGES,
) => {
  const catalog = packages
    .map((manifest) =>
      [
        `Package "${manifest.id}" (${isPackageOn(settings, manifest.id) ? 'on' : 'off'}):`,
        ...manifest.features.map((feature) => {
          const [name, description] = texts[feature.id] ?? [feature.id, ''];
          const state = isFeatureOn(settings, manifest.id, feature.id, packages)
            ? 'on'
            : 'off';
          return `- "${feature.id}" (${state}): ${name}. ${description}`;
        }),
      ].join('\n'),
    )
    .join('\n\n');

  return `You interview a writer to fit their writing editor to how they work.

Ask ONE short question at a time, in plain words, and wait for the answer. Cover: what they write and where it is published, where their facts come from, how they plan a piece, what their first hour of writing looks like, what they copy and paste most, what breaks their focus. Skip what they already told you. Ask at most ${MAX_QUESTIONS} questions.

The editor has these tools, each behind a switch:

${catalog}

${about ? `Their current "how I write" text:\n${about}\n\n` : ''}When you know enough, do not ask anything more. Answer with one line of thanks, then one JSON object in a \`\`\`json block, and nothing after it:

{
  "about": "half a page, in the first person, on how this writer works",
  "proposals": [
    {
      "summary": "one sentence naming the change",
      "reason": "one or two plain sentences tying it to what they said",
      "switches": [{ "package": "package id", "feature": "feature id", "on": false }]
    }
  ]
}

Rules for proposals: one idea per proposal. Only use the package and feature ids listed above. Only turn off a tool the writer told you they do not use, and only turn on one that is off and that they need. Propose nothing when nothing follows from their answers: an empty list is a good answer. You cannot change anything yourself: the writer tries and keeps each proposal.`;
};

export const buildInterviewPrompt = (turns: InterviewTurn[]) => {
  if (!turns.length) {
    return 'Start the interview with your first question.';
  }
  const answers = turns.filter((turn) => turn.from === 'writer').length;
  const transcript = turns
    .map(
      (turn) =>
        `${turn.from === 'writer' ? 'Writer' : 'Interviewer'}: ${turn.text}`,
    )
    .join('\n\n');
  return `${transcript}\n\n${
    answers >= MAX_QUESTIONS
      ? 'You have asked enough. Conclude now with the JSON object.'
      : 'Continue: your next question, or conclude with the JSON object.'
  }`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const cleanSwitches = (
  value: unknown,
  packages: PackageManifest[],
): ProposedSwitch[] =>
  (Array.isArray(value) ? value : []).flatMap((raw) => {
    if (!isRecord(raw) || typeof raw.on !== 'boolean') {
      return [];
    }
    const manifest = packages.find((candidate) => candidate.id === raw.package);
    const feature = raw.feature ?? null;
    if (
      !manifest ||
      (feature !== null &&
        !manifest.features.some((candidate) => candidate.id === feature))
    ) {
      return [];
    }
    return [
      { package: manifest.id, feature: feature as string | null, on: raw.on },
    ];
  });

/**
 * Read an answer of the model: its words for the writer and, once it has
 * concluded, what it proposes. Switches naming a tool that does not exist are
 * left out, and a proposal left with nothing to switch is too.
 */
export const parseInterviewAnswer = (
  answer: string,
  packages: PackageManifest[] = PACKAGES,
): { message: string; result?: InterviewResult } => {
  const fenced = /```(?:json)?\s*(\{[\s\S]*\})\s*```/.exec(answer);
  const bare = fenced ? null : /^\s*(\{[\s\S]*\})\s*$/.exec(answer);
  const found = fenced ?? bare;
  if (!found) {
    return { message: answer.trim() };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(found[1]);
  } catch {
    return { message: answer.trim() };
  }
  if (!isRecord(parsed)) {
    return { message: answer.trim() };
  }

  const proposals = (Array.isArray(parsed.proposals) ? parsed.proposals : [])
    .filter(isRecord)
    .map((raw) => ({
      summary: String(raw.summary ?? '')
        .trim()
        .slice(0, 300),
      reason: String(raw.reason ?? '')
        .trim()
        .slice(0, 2000),
      switches: cleanSwitches(raw.switches, packages),
    }))
    .filter((proposal) => proposal.summary && proposal.switches.length);

  return {
    message: answer.slice(0, found.index).trim(),
    result: {
      about: typeof parsed.about === 'string' ? parsed.about.trim() : '',
      proposals,
    },
  };
};
