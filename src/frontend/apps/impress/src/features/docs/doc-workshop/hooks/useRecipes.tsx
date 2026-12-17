import { VariantType, useToastProvider } from '@gouvfr-lasuite/ui-components';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';
import { KEY_SHELF, errorMessage } from '@/docs/doc-kit/api/kit';
import { ShelfSource } from '@/docs/doc-kit/types';
import { askLLM } from '@/docs/doc-kit/utils/llm';
import { useWeaveSettingsStore } from '@/docs/doc-outline/stores/useOutlineStore';
import {
  getCursorQuery,
  insertBlocksAtCursor,
} from '@/docs/doc-outline/utils/editorBridge';

import { Recipe } from '../types';
import {
  RECIPE_SYSTEM,
  buildRecipePrompt,
  recipeNeeds,
  recipesOf,
  shelfAsText,
} from '../utils/recipes';

import { useSafeMode, useWorkshopSettings } from './useFeatures';

/** The recipes in force: none in safe mode. */
export const useRecipes = () => {
  const settings = useWorkshopSettings();
  const safeMode = useSafeMode();
  return useMemo(
    () => (safeMode ? [] : recipesOf(settings)),
    [settings, safeMode],
  );
};

/**
 * Run a recipe at the cursor. The writer keeps typing while the model
 * answers: the result lands after the block the command was called from.
 */
export const useRunRecipe = (editor: DocsBlockNoteEditor, docId: string) => {
  const { t } = useTranslation();
  const { toast } = useToastProvider();
  const queryClient = useQueryClient();

  return useCallback(
    async (recipe: Recipe) => {
      const insert = async (markdown: string, afterId?: string) => {
        const blocks = await editor.tryParseMarkdownToBlocks(markdown);
        if (afterId && editor.getBlock(afterId)) {
          editor.insertBlocks(blocks, afterId, 'after');
        } else {
          insertBlocksAtCursor(editor, blocks);
        }
      };

      try {
        if (recipe.kind === 'template') {
          await insert(recipe.prompt);
          return;
        }
        const needs = recipeNeeds(recipe);
        const origin = editor.getTextCursorPosition().block.id;
        const weave = useWeaveSettingsStore.getState();
        toast(
          t('Running “{{name}}”…', {
            description: 'Toast while a recipe waits for the model',
            name: recipe.name,
          }),
          VariantType.INFO,
          { duration: 3000 },
        );
        const answer = await askLLM({
          provider: weave.provider,
          apiKey: weave.apiKey,
          model: weave.model,
          system: RECIPE_SYSTEM,
          prompt: buildRecipePrompt(recipe, {
            paragraph: needs.paragraph ? getCursorQuery(editor) : undefined,
            shelf: needs.shelf
              ? shelfAsText(
                  queryClient.getQueryData<ShelfSource[]>([KEY_SHELF, docId]),
                )
              : undefined,
          }),
        });
        await insert(answer, origin);
      } catch (error) {
        toast(
          `${t('“{{name}}” did not work:', {
            description: 'Toast prefix when a recipe fails',
            name: recipe.name,
          })} ${errorMessage(error)}`,
          VariantType.ERROR,
          { duration: 8000 },
        );
      }
    },
    [editor, docId, queryClient, t, toast],
  );
};
