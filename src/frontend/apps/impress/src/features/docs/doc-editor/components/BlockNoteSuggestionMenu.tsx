import { combineByGroup } from '@blocknote/core';
import { filterSuggestionItems } from '@blocknote/core/extensions';
import { getDiagramSlashMenuItems } from '@blocknote/diagram-block';
import { getMathSlashMenuItems } from '@blocknote/math-block';
import {
  DefaultReactSuggestionItem,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  getPageBreakReactSlashMenuItems,
  useBlockNoteEditor,
  useDictionary,
} from '@blocknote/react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Icon } from '@/components';
import { requestChart } from '@/docs/doc-kit/hooks/useChartHotkey';
import { PAYWALL_MARKER } from '@/docs/doc-kit/utils/substack';
import { openOutlinePullMenu } from '@/docs/doc-outline/components/OutlinePullMenu';
import { FeatureId, useFeatures } from '@/docs/doc-workshop';
import { useRecipes, useRunRecipe } from '@/docs/doc-workshop/hooks/useRecipes';

import {
  DocsBlockSchema,
  DocsInlineContentSchema,
  DocsStyleSchema,
} from '../types';

import BlockNoteAI from './AI';
import {
  getCalloutReactSlashMenuItems,
  getDocChildrenReactSlashMenuItems,
  getPdfReactSlashMenuItems,
} from './custom-blocks';
import {
  getLinksGroupTitle,
  useGetInterlinkingMenuItems,
} from './custom-inline-content';
import XLMultiColumn from './xl-multi-column';

const getMultiColumnSlashMenuItems =
  XLMultiColumn?.getMultiColumnSlashMenuItems;

const getAISlashMenuItems = BlockNoteAI?.getAISlashMenuItems;

export const BlockNoteSuggestionMenu = ({
  aiAllowed,
  outlineAllowed = false,
  docId = '',
}: {
  aiAllowed: boolean;
  outlineAllowed?: boolean;
  docId?: string;
}) => {
  const editor = useBlockNoteEditor<
    DocsBlockSchema,
    DocsInlineContentSchema,
    DocsStyleSchema
  >();
  const { t } = useTranslation();
  const features = useFeatures();
  const recipes = useRecipes();
  const runRecipe = useRunRecipe(editor, docId);
  const dictionaryDate = useDictionary();
  const basicBlocksName = dictionaryDate.slash_menu.page_break.group;
  const fileBlocksName = dictionaryDate.slash_menu.file.group;

  const getInterlinkingMenuItems = useGetInterlinkingMenuItems();

  const getSlashMenuItems = useMemo(() => {
    // We insert it after the "Code Block" item to have the interlinking block displayed after the basic blocks
    const defaultMenu = getDefaultReactSlashMenuItems(editor).filter(
      (item) =>
        !/^(toggle_)?heading_[4-6]$/.test(
          (item as DefaultReactSuggestionItem & { key: string }).key,
        ),
    );

    const toolItems: [FeatureId, DefaultReactSuggestionItem][] = [
      [
        'pull',
        {
          title: t('Pull from outline', {
            description: 'Slash menu item opening the outline menu',
          }),
          subtext: t('Bring in the best matching point of your outline', {
            description: 'Description of the pull from outline slash item',
          }),
          aliases: ['outline', 'pull', 'data', 'chart', 'argument'],
          group: basicBlocksName,
          icon: <Icon iconName="playlist_add" $size="18px" />,
          // Once the slash menu has closed and cleared its query
          onItemClick: () => setTimeout(() => openOutlinePullMenu(editor)),
        },
      ],
      [
        'charts',
        {
          title: t('Chart this paragraph', {
            description: 'Slash menu item asking for a chart',
          }),
          subtext: t('Your chart maker draws it while you keep writing', {
            description: 'Description of the chart slash item',
          }),
          aliases: ['chart', 'graph', 'visualize', 'plot'],
          group: basicBlocksName,
          icon: <Icon iconName="insert_chart" $size="18px" />,
          onItemClick: () => setTimeout(requestChart),
        },
      ],
      [
        'publish',
        {
          title: t('Paywall marker', {
            description: 'Slash menu item inserting the paywall marker',
          }),
          subtext: t('Marks where the paywall goes when you publish', {
            description: 'Description of the paywall slash item',
          }),
          aliases: ['paywall', 'paid', 'subscribers'],
          group: basicBlocksName,
          icon: <Icon iconName="lock" $size="18px" />,
          onItemClick: () => {
            const { block } = editor.getTextCursorPosition();
            const isEmpty =
              block.type === 'paragraph' &&
              Array.isArray(block.content) &&
              block.content.length === 0;
            const marker = isEmpty
              ? editor.updateBlock(block, { content: PAYWALL_MARKER })
              : editor.insertBlocks(
                  [{ type: 'paragraph', content: PAYWALL_MARKER }],
                  block.id,
                  'after',
                )[0];
            const [next] = editor.insertBlocks(
              [{ type: 'paragraph' }],
              marker.id,
              'after',
            );
            editor.setTextCursorPosition(next.id, 'start');
          },
        },
      ],
    ];
    const outlineItems = outlineAllowed
      ? toolItems
          .filter(([feature]) => features.has(feature))
          .map(([, item]) => item)
      : [];

    // The commands the writer or their agent made in the workshop
    const recipeItems: DefaultReactSuggestionItem[] = outlineAllowed
      ? recipes.map((recipe) => ({
          title: recipe.name,
          subtext: recipe.description,
          aliases: [recipe.id],
          group: t('My commands', {
            description: 'Group of the recipes in the slash menu',
          }),
          icon: <Icon iconName="auto_awesome" $size="18px" />,
          // Once the slash menu has closed and cleared its query
          onItemClick: () => setTimeout(() => void runRecipe(recipe)),
        }))
      : [];

    const combinedMenu = combineByGroup(
      defaultMenu,
      outlineItems,
      recipeItems,
      getPageBreakReactSlashMenuItems(editor),
      getMultiColumnSlashMenuItems?.(editor) || [],
      getPdfReactSlashMenuItems(editor, t, fileBlocksName),
      getCalloutReactSlashMenuItems(editor, t, basicBlocksName),
      getMathSlashMenuItems(editor),
      getDiagramSlashMenuItems(editor),
      aiAllowed && getAISlashMenuItems ? getAISlashMenuItems(editor) : [],
    );

    const index = combinedMenu.findIndex(
      (item) =>
        (item as DefaultReactSuggestionItem & { key: string })?.key ===
        'callout',
    );

    const newSlashMenuItems = [
      ...combinedMenu.slice(0, index + 1),
      ...getInterlinkingMenuItems(editor, t),
      ...getDocChildrenReactSlashMenuItems(editor, t, getLinksGroupTitle(t)),
      ...combinedMenu.slice(index + 1),
    ];

    return async (query: string) =>
      Promise.resolve(filterSuggestionItems(newSlashMenuItems, query));
  }, [
    editor,
    t,
    fileBlocksName,
    basicBlocksName,
    aiAllowed,
    outlineAllowed,
    features,
    recipes,
    runRecipe,
    getInterlinkingMenuItems,
  ]);

  return (
    <SuggestionMenuController
      triggerCharacter="/"
      getItems={getSlashMenuItems}
    />
  );
};
