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
import { useOutlinePullStore } from '@/docs/doc-outline/stores/useOutlineStore';
import { useFocusStore } from '@/stores/useFocusStore';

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
}: {
  aiAllowed: boolean;
  outlineAllowed?: boolean;
}) => {
  const editor = useBlockNoteEditor<
    DocsBlockSchema,
    DocsInlineContentSchema,
    DocsStyleSchema
  >();
  const { t } = useTranslation();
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

    const outlineItems: DefaultReactSuggestionItem[] = outlineAllowed
      ? [
          {
            title: t('Pull from outline', {
              description: 'Slash menu item opening the outline picker',
            }),
            subtext: t('Bring in the best matching point of your outline', {
              description: 'Description of the pull from outline slash item',
            }),
            aliases: ['outline', 'pull', 'data', 'chart', 'argument'],
            group: basicBlocksName,
            icon: <Icon iconName="playlist_add" $size="18px" />,
            onItemClick: () => {
              useFocusStore.getState().addLastFocus(editor.domElement ?? null);
              useOutlinePullStore.getState().open();
            },
          },
        ]
      : [];

    const combinedMenu = combineByGroup(
      defaultMenu,
      outlineItems,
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
    getInterlinkingMenuItems,
  ]);

  return (
    <SuggestionMenuController
      triggerCharacter="/"
      getItems={getSlashMenuItems}
    />
  );
};
