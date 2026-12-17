import { describe, expect, it } from 'vitest';

import { Recipe } from '../types';
import {
  buildRecipePrompt,
  cleanRecipe,
  recipeId,
  recipeNeeds,
  recipesOf,
  shelfAsText,
  withRecipe,
  withoutRecipe,
} from '../utils/recipes';

const recipe: Recipe = {
  id: 'counter',
  name: 'Counter-argument',
  description: 'The strongest objection',
  kind: 'ask',
  input: 'paragraph',
  source: null,
  prompt: 'Give the strongest counter-argument.',
  output: 'text',
};

describe('recipes', () => {
  it('makes an id from a name', () => {
    expect(recipeId('  Résumé du “Q3” — vite! ')).toBe('resume-du-q3-vite');
    expect(recipeId('x'.repeat(60))).toHaveLength(40);
  });

  it('keeps only what a recipe is made of', () => {
    expect(
      cleanRecipe({ ...recipe, code: 'alert(1)', name: ' Counter-argument ' }),
    ).toEqual(recipe);
    expect(cleanRecipe({ id: 'a', name: 'A', prompt: 'p' })).toEqual({
      id: 'a',
      name: 'A',
      description: '',
      kind: 'ask',
      input: 'paragraph',
      source: null,
      prompt: 'p',
      output: 'text',
    });
  });

  it.each([
    null,
    'x',
    [],
    { ...recipe, id: 'Has Space' },
    { ...recipe, name: '' },
    { ...recipe, prompt: ' ' },
    { ...recipe, kind: 'code' },
    { ...recipe, input: 'document' },
    { ...recipe, output: 'html' },
    { ...recipe, source: { kind: 'web' } },
  ])('refuses %j', (raw) => {
    expect(cleanRecipe(raw)).toBeNull();
  });

  it('adds, replaces and removes in the settings', () => {
    const added = withRecipe({ packages: {} }, recipe);
    expect(added).toEqual({ schema: 1, packages: {}, recipes: [recipe] });

    const renamed = withRecipe(added, { ...recipe, name: 'Objection' });
    expect(recipesOf(renamed).map((r) => r.name)).toEqual(['Objection']);

    expect(withoutRecipe(renamed, 'counter')).toEqual({
      schema: 1,
      packages: {},
    });
  });

  it('leaves out of the settings what is not a recipe', () => {
    expect(
      recipesOf({
        recipes: [recipe, { id: 'x' }, 'no'] as unknown as Recipe[],
      }),
    ).toEqual([recipe]);
    expect(recipesOf(undefined)).toEqual([]);
  });

  it('says what a recipe reaches', () => {
    expect(recipeNeeds(recipe)).toEqual({
      paragraph: true,
      shelf: false,
      model: true,
    });
    expect(
      recipeNeeds({ ...recipe, kind: 'template', source: { kind: 'shelf' } }),
    ).toEqual({ paragraph: false, shelf: false, model: false });
  });

  it('only sends what the recipe asks for', () => {
    const context = {
      paragraph: 'Cloud grew 30%.',
      shelf: '## Revenue\nAWS | 100',
    };

    const plain = buildRecipePrompt(recipe, context);
    expect(plain).toContain('<paragraph>\nCloud grew 30%.\n</paragraph>');
    expect(plain).not.toContain('<sources>');
    expect(plain).toContain('plain paragraphs');

    const withShelf = buildRecipePrompt(
      { ...recipe, input: 'none', source: { kind: 'shelf' }, output: 'table' },
      context,
    );
    expect(withShelf).not.toContain('<paragraph>');
    expect(withShelf).toContain('<sources>\n## Revenue');
    expect(withShelf).toContain('one Markdown table');
  });

  it('writes the shelf as text within its budget', () => {
    const text = shelfAsText([
      {
        kind: 'dataset',
        name: 'Revenue',
        source: 'Filings',
        columns: ['Company', 'Rev'],
        rows: [
          ['AWS', 100],
          ['Azure', null],
        ],
      },
      { kind: 'document', name: 'Notes', text: 'x'.repeat(10000) },
      { kind: 'document', name: 'Huge', text: 'y'.repeat(6000) },
      { kind: 'document', name: 'More', text: 'z'.repeat(6000) },
      { kind: 'document', name: 'Even more', text: 'z'.repeat(6000) },
      { kind: 'document', name: 'Too much', text: 'w'.repeat(6000) },
    ]);

    expect(text).toContain(
      '## Revenue (source: Filings)\nCompany | Rev\nAWS | 100\nAzure | ',
    );
    expect(text).toContain('## Notes\n' + 'x'.repeat(6000));
    expect(text).not.toContain('x'.repeat(6001));
    expect(text).not.toContain('Too much');
    expect(text.length).toBeLessThanOrEqual(30000 + 20);
  });
});
