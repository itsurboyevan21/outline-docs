import {
  Button,
  Checkbox,
  Input,
  Select,
  TextArea,
} from '@gouvfr-lasuite/ui-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';
import {
  Hint,
  Row,
  Section,
  useGuarded,
} from '@/docs/doc-kit/components/kitUi';

import { useSaveWorkshopSettings } from '../api/workshop';
import { useWorkshopSettings } from '../hooks/useFeatures';
import { Recipe } from '../types';
import {
  MAX_RECIPES,
  cleanRecipe,
  recipeId,
  recipeNeeds,
  recipesOf,
  withRecipe,
  withoutRecipe,
} from '../utils/recipes';

const EMPTY = {
  name: '',
  description: '',
  kind: 'ask' as Recipe['kind'],
  prompt: '',
  output: 'text' as Recipe['output'],
  paragraph: true,
  shelf: false,
};

/**
 * Recipes: the writer's own commands of the slash menu, made without code.
 * Each one says what it reaches, and is a change like another: in the
 * history, and undone from there.
 */
export const RecipesSection = ({ locked }: { locked: boolean }) => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const settings = useWorkshopSettings();
  const { mutateAsync: save } = useSaveWorkshopSettings();
  const recipes = recipesOf(settings);
  const [isAdding, setIsAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const reaches = (recipe: Recipe) => {
    const needs = recipeNeeds(recipe);
    return [
      needs.paragraph &&
        t('Reads the paragraph at the cursor', {
          description: 'What a recipe reaches: the paragraph',
        }),
      needs.shelf &&
        t('Reads the shelf of the post', {
          description: 'What a recipe reaches: the shelf',
        }),
      needs.model
        ? t('Asks your own model', {
            description: 'What a recipe reaches: the model',
          })
        : t('Inserts a fixed text', {
            description: 'What a recipe does: a template',
          }),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const draft = cleanRecipe({
    id: recipeId(form.name),
    name: form.name,
    description: form.description,
    kind: form.kind,
    input: form.paragraph ? 'paragraph' : 'none',
    source: form.shelf ? { kind: 'shelf' } : null,
    prompt: form.prompt,
    output: form.output,
  });

  const handleAdd = () => {
    if (!draft) {
      return;
    }
    void guarded(async () => {
      await save({
        settings: withRecipe(settings, draft),
        summary: t('Added the command “{{name}}”', {
          description: 'History entry: a recipe was added',
          name: draft.name,
        }),
      });
      setForm(EMPTY);
      setIsAdding(false);
    });
  };

  return (
    <Section
      title={t('My commands', {
        description: 'Title of the recipes of the workshop',
      })}
      hint={t(
        'Your own commands of the slash menu, made without code: an instruction for your own model, or a text to insert. Type / in the draft to run one.',
        { description: 'Hint of the recipes of the workshop' },
      )}
    >
      {recipes.map((recipe) => (
        <Row key={recipe.id}>
          <Box $flex="1" $gap="3xs">
            <Text $size="sm" $weight="bold">
              {recipe.name}
            </Text>
            {recipe.description && <Hint>{recipe.description}</Hint>}
            <Hint>{reaches(recipe)}</Hint>
          </Box>
          <Button
            size="small"
            variant="tertiary"
            color="neutral"
            disabled={locked}
            aria-label={t('Remove the command “{{name}}”', {
              description: 'Accessible name of the remove button of a recipe',
              name: recipe.name,
            })}
            onClick={() =>
              void guarded(() =>
                save({
                  settings: withoutRecipe(settings, recipe.id),
                  summary: t('Removed the command “{{name}}”', {
                    description: 'History entry: a recipe was removed',
                    name: recipe.name,
                  }),
                }),
              )
            }
          >
            {t('Remove', { description: 'Button removing a recipe' })}
          </Button>
        </Row>
      ))}

      {isAdding ? (
        <Box $gap="xs">
          <Input
            label={t('Name in the menu', {
              description: 'Label of the name of a recipe',
            })}
            maxLength={60}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <Input
            label={t('One line on what it does', {
              description: 'Label of the description of a recipe',
            })}
            maxLength={200}
            value={form.description}
            onChange={(event) =>
              setForm({ ...form, description: event.target.value })
            }
          />
          <Select
            label={t('What it does', {
              description: 'Label of the kind of a recipe',
            })}
            clearable={false}
            value={form.kind}
            options={[
              {
                value: 'ask',
                label: t('Asks my model', {
                  description: 'Kind of recipe: an instruction for the model',
                }),
              },
              {
                value: 'template',
                label: t('Inserts a text as is', {
                  description: 'Kind of recipe: a template',
                }),
              },
            ]}
            onChange={(event) =>
              setForm({ ...form, kind: event.target.value as Recipe['kind'] })
            }
          />
          <TextArea
            label={
              form.kind === 'ask'
                ? t('Instruction for the model', {
                    description: 'Label of the prompt of a recipe',
                  })
                : t('Text to insert (Markdown)', {
                    description: 'Label of the text of a template recipe',
                  })
            }
            rows={4}
            maxLength={8000}
            value={form.prompt}
            onChange={(event) =>
              setForm({ ...form, prompt: event.target.value })
            }
          />
          {form.kind === 'ask' && (
            <>
              <Checkbox
                label={t('Give it the paragraph at the cursor', {
                  description: 'Option of a recipe: read the paragraph',
                })}
                checked={form.paragraph}
                onChange={(event) =>
                  setForm({ ...form, paragraph: event.target.checked })
                }
              />
              <Checkbox
                label={t('Give it the shelf of the post', {
                  description: 'Option of a recipe: read the shelf',
                })}
                checked={form.shelf}
                onChange={(event) =>
                  setForm({ ...form, shelf: event.target.checked })
                }
              />
              <Select
                label={t('Shape of the answer', {
                  description: 'Label of the output of a recipe',
                })}
                clearable={false}
                value={form.output}
                options={[
                  {
                    value: 'text',
                    label: t('Paragraphs', {
                      description: 'Output of a recipe: text',
                    }),
                  },
                  {
                    value: 'list',
                    label: t('A list', {
                      description: 'Output of a recipe: bullets',
                    }),
                  },
                  {
                    value: 'table',
                    label: t('A table', {
                      description: 'Output of a recipe: a table',
                    }),
                  },
                ]}
                onChange={(event) =>
                  setForm({
                    ...form,
                    output: event.target.value as Recipe['output'],
                  })
                }
              />
            </>
          )}
          <Box $direction="row" $gap="xs">
            <Button size="small" disabled={!draft} onClick={handleAdd}>
              {t('Add the command', {
                description: 'Button saving a new recipe',
              })}
            </Button>
            <Button
              size="small"
              variant="tertiary"
              color="neutral"
              onClick={() => setIsAdding(false)}
            >
              {t('Cancel', { description: 'Button closing the recipe form' })}
            </Button>
          </Box>
        </Box>
      ) : (
        <Box $direction="row">
          <Button
            size="small"
            variant="secondary"
            disabled={locked || recipes.length >= MAX_RECIPES}
            onClick={() => setIsAdding(true)}
          >
            {t('New command', {
              description: 'Button opening the form of a new recipe',
            })}
          </Button>
        </Box>
      )}
    </Section>
  );
};
