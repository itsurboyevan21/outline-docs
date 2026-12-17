import { describe, expect, it } from 'vitest';

import { HOW_EVAN_WRITES, howEvanWrites } from '../packages';
import { PackageManifest } from '../types';
import {
  buildSetupFile,
  featuresOn,
  isDefaultSetup,
  isFeatureOn,
  isFeatureSwitchedOn,
  parseSetupFile,
  withFeature,
  withPackage,
} from '../utils/profile';

const P = HOW_EVAN_WRITES;

describe('feature switches', () => {
  it('has every feature on for a writer who changed nothing', () => {
    for (const settings of [undefined, {}, { packages: {} }]) {
      expect([...featuresOn(settings, P)]).toEqual(
        howEvanWrites.features.map((feature) => feature.id),
      );
      expect(isDefaultSetup(settings)).toBe(true);
    }
  });

  it('turns one feature off and leaves the others alone', () => {
    const settings = withFeature(undefined, P, 'check', false);

    expect(settings).toEqual({
      schema: 1,
      packages: { [P]: { features: { check: false } } },
    });
    expect(isFeatureOn(settings, P, 'check')).toBe(false);
    expect(isFeatureOn(settings, P, 'charts')).toBe(true);
    expect(isDefaultSetup(settings)).toBe(false);
  });

  it('only keeps what differs from the defaults', () => {
    const off = withFeature(undefined, P, 'check', false);
    const back = withFeature(off, P, 'check', true);

    expect(back).toEqual({ schema: 1, packages: {} });
    expect(isDefaultSetup(back)).toBe(true);
  });

  it('turns off what requires a feature that is off, without losing its switch', () => {
    const settings = withFeature(undefined, P, 'charts', false);

    expect(isFeatureOn(settings, P, 'logos')).toBe(false);
    expect(isFeatureSwitchedOn(settings, P, 'logos')).toBe(true);
    expect(
      isFeatureOn(withFeature(settings, P, 'charts', true), P, 'logos'),
    ).toBe(true);
  });

  it('turns a whole package off and remembers its switches', () => {
    const one = withFeature(undefined, P, 'publish', false);
    const off = withPackage(one, P, false);

    expect(featuresOn(off, P).size).toBe(0);

    const on = withPackage(off, P, true);
    expect(on).toEqual(one);
  });

  it('keeps what else the settings hold', () => {
    const settings = withFeature({ hotkeys: { chart: 'g' } }, P, 'pull', false);

    expect(settings.hotkeys).toEqual({ chart: 'g' });
  });

  it('has a feature off when no package declares it', () => {
    expect(isFeatureOn({}, P, 'teleport')).toBe(false);
    expect(isFeatureOn({}, 'unknown', 'pull')).toBe(false);
  });

  it('does not loop on features requiring each other', () => {
    const packages: PackageManifest[] = [
      {
        id: 'loop',
        version: '1',
        builtIn: false,
        features: [
          { id: 'a', requires: ['b'] },
          { id: 'b', requires: ['a'] },
        ],
      },
    ];

    expect(isFeatureOn({}, 'loop', 'a', packages)).toBe(false);
  });
});

describe('setup file', () => {
  it('goes out and comes back the same', () => {
    const settings = withPackage(
      withFeature(undefined, P, 'agent', false),
      P,
      false,
    );
    const file = buildSetupFile(settings, 'agent', new Date('2026-12-17'));

    expect(file.format).toBe('docs-setup');
    expect(file.exported_at).toBe('2026-12-17T00:00:00.000Z');
    expect(parseSetupFile(JSON.stringify(file))).toEqual({
      settings,
      chart_route: 'agent',
    });
  });

  it('exports the defaults as an empty list of changes', () => {
    expect(buildSetupFile(undefined, 'key').settings).toEqual({
      schema: 1,
      packages: {},
    });
  });

  it.each([
    'not json',
    '[]',
    '{"format":"docs-style-pack","version":1,"settings":{}}',
    '{"format":"docs-setup","version":1}',
    '{"format":"docs-setup","version":1,"settings":[]}',
  ])('refuses %s', (text) => {
    expect(() => parseSetupFile(text)).toThrow('This is not a setup file.');
  });

  it('refuses a file of a newer version', () => {
    expect(() =>
      parseSetupFile('{"format":"docs-setup","version":2,"settings":{}}'),
    ).toThrow('newer version');
  });

  it('carries recipes, and only real ones', () => {
    const setup = parseSetupFile(
      JSON.stringify({
        format: 'docs-setup',
        version: 1,
        settings: {
          recipes: [
            { id: 'tldr', name: 'TL;DR', prompt: 'Sum it up.', code: 'x' },
            { id: 'Bad Id', name: 'No', prompt: 'p' },
          ],
        },
      }),
    );

    expect(setup.settings.recipes).toEqual([
      {
        id: 'tldr',
        name: 'TL;DR',
        description: '',
        kind: 'ask',
        input: 'paragraph',
        source: null,
        prompt: 'Sum it up.',
        output: 'text',
      },
    ]);
  });

  it('only takes switches from a file', () => {
    const setup = parseSetupFile(
      JSON.stringify({
        format: 'docs-setup',
        version: 1,
        chart_route: 'elsewhere',
        settings: {
          extra: '<script>',
          packages: {
            [P]: {
              enabled: 'no',
              code: 'alert(1)',
              features: { charts: false, check: 'off', pull: true },
            },
            broken: 'yes',
            other: { enabled: false },
          },
        },
      }),
    );

    expect(setup).toEqual({
      settings: {
        schema: 1,
        packages: {
          [P]: { features: { charts: false } },
          other: { enabled: false },
        },
      },
      chart_route: undefined,
    });
  });
});
