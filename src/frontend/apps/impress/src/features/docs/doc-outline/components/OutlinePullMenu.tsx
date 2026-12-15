import { SuggestionMenu } from '@blocknote/core/extensions';
import {
  SuggestionMenuController,
  SuggestionMenuProps,
  useBlockNoteEditor,
  useExtension,
  useExtensionState,
} from '@blocknote/react';
import { VariantType, useToastProvider } from '@gouvfr-lasuite/ui-components';
import { announce } from '@react-aria/live-announcer';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Card, Icon, Text } from '@/components';
import {
  DocsBlockNoteEditor,
  DocsBlockSchema,
  DocsInlineContentSchema,
  DocsStyleSchema,
} from '@/docs/doc-editor/types';
import { appendTrail } from '@/docs/doc-kit/api/kit';
import { usePullSources } from '@/docs/doc-kit/hooks/usePullSources';
import { isKitItemId, kitItemRef } from '@/docs/doc-kit/utils/kitItems';
import { isSafeUrl } from '@/utils/url';

import { useMarkOutlineItemUsed } from '../api/useOutline';
import { MatcherStatus, useOutlineMatcher } from '../hooks/useOutlineMatcher';
import {
  useOutlinePullStore,
  useWeaveSettingsStore,
} from '../stores/useOutlineStore';
import { OutlineItem, OutlineItemKind } from '../types';
import { getCursorQuery, insertBlocksAtCursor } from '../utils/editorBridge';
import { itemPreview } from '../utils/outlineItems';
import {
  OUTLINE_TRIGGER,
  PullMenuRow,
  buildPullMenuRows,
  withoutTrigger,
} from '../utils/pullMenu';
import { weaveItem } from '../utils/weave';

const KIND_ICONS: Record<OutlineItemKind, string> = {
  data: 'bar_chart',
  chart: 'insert_chart',
  argument: 'lightbulb',
};

const chartUrl = (item: OutlineItem) => {
  const url = item.blocks[0]?.props?.url;
  return typeof url === 'string' &&
    url &&
    !url.includes('media-check') &&
    isSafeUrl(url)
    ? url
    : undefined;
};

/**
 * Open the outline menu at the cursor without typing the trigger, for the
 * keyboard shortcut and the slash menu.
 */
export const openOutlinePullMenu = (editor: DocsBlockNoteEditor) => {
  editor.getExtension(SuggestionMenu)?.openSuggestionMenu(OUTLINE_TRIGGER);
};

/** Longest a menu takes to reopen on a section, closing included. */
const REOPEN_GRACE_MS = 500;

const PullMenuContext = createContext<{
  status: MatcherStatus;
  canWeave: boolean;
}>({ status: 'idle', canWeave: false });

const rowKey = (row: PullMenuRow) =>
  row.type === 'item'
    ? `item-${row.item.id}`
    : row.type === 'section'
      ? `section-${row.context}`
      : row.type;

/** The list shown at the cursor. The editor keeps the focus and the keys. */
const PullMenuList = ({
  items: rows,
  selectedIndex,
  onItemClick,
}: SuggestionMenuProps<PullMenuRow>) => {
  const { t } = useTranslation();
  const { status, canWeave } = useContext(PullMenuContext);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const kindLabels: Record<OutlineItemKind, string> = {
    data: t('Data', { description: 'Kind of an outline item: a data point' }),
    chart: t('Chart', { description: 'Kind of an outline item: a chart' }),
    argument: t('Argument', {
      description: 'Kind of an outline item: an argument',
    }),
  };

  const statusLabel =
    status === 'loading'
      ? t('Loading smart matching…', {
          description: 'Status of the outline matcher while its model loads',
        })
      : status === 'keyword-only'
        ? t('Keyword matching', {
            description:
              'Status of the outline matcher when the model is unavailable',
          })
        : '';

  const selected =
    selectedIndex === undefined ? undefined : rows[selectedIndex];

  return (
    <Card
      id="bn-suggestion-menu"
      role="listbox"
      aria-label={t('Pull from outline', {
        description: 'Accessible name of the outline menu',
      })}
      $radius="var(--c--globals--spacings--xs)"
      $width="min(460px, calc(100vw - 2rem))"
      $padding="none"
      $css="box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.12);"
    >
      <Box
        ref={listRef}
        $padding="3xs"
        $css={css`
          max-height: min(50vh, 380px);
          overflow-y: auto;
        `}
      >
        {rows.map((row, index) => {
          const isSelected = index === selectedIndex;
          const rowProps = {
            id: `bn-suggestion-menu-item-${index}`,
            role: 'option',
            'aria-selected': isSelected,
            onClick: () => onItemClick?.(row),
            $direction: 'row',
            $align: 'flex-start',
            $gap: 'xs',
            $padding: { vertical: '3xs', horizontal: 'xs' },
            $radius: 'var(--c--globals--spacings--3xs)',
            $css: css`
              cursor: pointer;
              background: ${
                isSelected
                  ? 'var(--c--contextuals--background--semantic--neutral--tertiary)'
                  : 'transparent'
              };
            `,
          } as const;

          if (row.type === 'item') {
            const { item } = row;
            const imageUrl = item.kind === 'chart' ? chartUrl(item) : '';
            return (
              <Box
                key={rowKey(row)}
                {...rowProps}
                $css={css`
                  ${rowProps.$css}
                  opacity: ${row.used ? 0.6 : 1};
                `}
              >
                <Icon
                  iconName={KIND_ICONS[item.kind]}
                  $size="18px"
                  $theme="brand"
                  aria-label={kindLabels[item.kind]}
                />
                <Box $flex="1" $css="min-width: 0;">
                  {imageUrl && isSelected && (
                    <img
                      src={imageUrl}
                      alt=""
                      style={{
                        maxHeight: 120,
                        maxWidth: '100%',
                        objectFit: 'contain',
                        alignSelf: 'flex-start',
                      }}
                    />
                  )}
                  {/* The whole point is readable before it is pulled: the
                      highlighted row unfolds */}
                  <Text
                    $size="sm"
                    $css={css`
                      display: -webkit-box;
                      -webkit-line-clamp: ${isSelected ? 8 : 1};
                      -webkit-box-orient: vertical;
                      overflow: hidden;
                    `}
                  >
                    {itemPreview(item, isSelected ? 700 : 120) ||
                      kindLabels[item.kind]}
                  </Text>
                  <Text $size="xs" $variation="secondary">
                    {[
                      row.best
                        ? t('Best match', {
                            description: 'Tag of the top outline match',
                          })
                        : '',
                      row.used
                        ? t('Already used', {
                            description:
                              'Tag of an outline item already pulled into the draft',
                          })
                        : '',
                      item.context,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </Box>
              </Box>
            );
          }

          const label =
            row.type === 'section'
              ? row.context ||
                t('Top of the outline', {
                  description:
                    'Name of the outline section holding the points above any heading',
                })
              : row.type === 'back'
                ? t('All sections', {
                    description:
                      'Outline menu row going back to the list of sections',
                  })
                : t('Upload your outline', {
                    description:
                      'Outline menu row opening the upload dialog when there is no outline',
                  });

          return (
            <Box key={rowKey(row)} {...rowProps} $align="center">
              <Icon
                iconName={
                  row.type === 'section'
                    ? 'folder'
                    : row.type === 'back'
                      ? 'arrow_back'
                      : 'upload_file'
                }
                $size="18px"
                $theme="neutral"
                aria-hidden
              />
              <Text $size="sm" $flex="1">
                {label}
              </Text>
              {row.type === 'section' && (
                <Text $size="xs" $variation="secondary">
                  {t('{{unused}} of {{count}} left', {
                    unused: row.unused,
                    count: row.count,
                    description:
                      'Points of an outline section not pulled yet, out of its total',
                  })}
                </Text>
              )}
              {row.type === 'section' && (
                <Icon iconName="chevron_right" $size="18px" aria-hidden />
              )}
            </Box>
          );
        })}
      </Box>
      <Box
        $direction="row"
        $justify="space-between"
        $gap="xs"
        $padding={{ vertical: '3xs', horizontal: 'xs' }}
        $css={css`
          border-top: 1px solid var(--c--contextuals--border--surface--primary);
        `}
      >
        <Text $size="xs" $variation="secondary">
          {selected?.type === 'item'
            ? canWeave
              ? t('Enter insert · Alt+Enter weave in · Esc close', {
                  description: 'Keyboard hints of the outline menu on a point',
                })
              : t('Enter insert · Esc close', {
                  description:
                    'Keyboard hints of the outline menu on a point, without LLM key',
                })
            : t('Enter open · type to filter · Esc close', {
                description: 'Keyboard hints of the outline menu on a section',
              })}
        </Text>
        {statusLabel && (
          <Text $size="xs" $variation="secondary" aria-live="polite">
            {statusLabel}
          </Text>
        )}
      </Box>
    </Card>
  );
};

/**
 * The outline menu: typing `+++` in the draft opens it at the cursor.
 *
 * It leads with the best match for the paragraph being written. Typing goes
 * on filtering, the sections below let the writer browse the outline as a
 * tree, Enter inserts and Escape leaves the text as typed. Nothing shows up
 * unless the writer asks for it.
 */
export const OutlinePullMenu = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const { toast } = useToastProvider();
  const editor = useBlockNoteEditor<
    DocsBlockSchema,
    DocsInlineContentSchema,
    DocsStyleSchema
  >();
  const suggestionMenu = useExtension(SuggestionMenu);
  const isShown = useExtensionState(SuggestionMenu, {
    selector: (state) =>
      !!state?.show && state.triggerCharacter === OUTLINE_TRIGGER,
  });
  const queryClient = useQueryClient();
  // The outline, plus the figures of the shelf and the charts already made
  const { pullable: outline } = usePullSources(docId);
  const { rank, status } = useOutlineMatcher(outline);
  const { mutate: markUsed } = useMarkOutlineItemUsed(docId);
  const weaveSettings = useWeaveSettingsStore();
  const canWeave = !!weaveSettings.apiKey;

  /**
   * The section being browsed. Opening a section closes the menu and opens
   * it again on that section: the scope outlives that reopening, and is
   * dropped by any other closing.
   */
  const [scope, setScope] = useState<string | null>(null);
  const reopenedAtRef = useRef(0);
  const wantsWeaveRef = useRef(false);

  useEffect(() => {
    if (!isShown && Date.now() - reopenedAtRef.current > REOPEN_GRACE_MS) {
      setScope(null);
    }
  }, [isShown]);

  // Alt+Enter weaves in: the menu only reports an Enter, note the modifier
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        wantsWeaveRef.current = event.altKey;
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const getItems = useCallback(
    async (typed: string): Promise<PullMenuRow[]> => {
      const items = outline?.items ?? [];
      const filter = typed.trim();
      const ranked = items.length
        ? await rank(filter || withoutTrigger(getCursorQuery(editor), typed))
        : [];
      return buildPullMenuRows({
        items,
        ranked,
        usedIds: outline?.used_item_ids,
        typed,
        scope,
      });
    },
    [editor, outline, rank, scope],
  );

  const browse = useCallback(
    (nextScope: string | null) => {
      reopenedAtRef.current = Date.now();
      setScope(nextScope);
      // Once the menu is mounted afresh for that scope
      setTimeout(() => suggestionMenu.openSuggestionMenu(OUTLINE_TRIGGER));
    },
    [suggestionMenu],
  );

  const pull = useCallback(
    (item: OutlineItem, blocks = item.blocks, afterBlockId?: string) => {
      if (afterBlockId) {
        try {
          editor.setTextCursorPosition(afterBlockId, 'end');
        } catch {
          // The paragraph is gone: insert where the writer is now
        }
      }
      const blockIds = insertBlocksAtCursor(editor, blocks);
      const fromKit = isKitItemId(item.id);
      if (!fromKit) {
        markUsed(item.id);
      }
      // Where it comes from stays attached to the draft, out of sight
      void appendTrail(queryClient, docId, [
        {
          block_ids: blockIds,
          kind: !fromKit
            ? 'outline'
            : item.kind === 'chart'
              ? 'chart'
              : 'dataset',
          ref: fromKit ? kitItemRef(item.id) : item.id,
          label: fromKit
            ? item.context
            : item.context || item.text.slice(0, 80),
          text: item.text,
        },
      ]);
      announce(
        t('Pulled from your outline', {
          description:
            'Screen reader announcement after inserting an outline item',
        }),
        'polite',
      );
    },
    [docId, editor, markUsed, queryClient, t],
  );

  const weave = useCallback(
    async (item: OutlineItem) => {
      // The writer may move on while the LLM writes: remember the paragraph
      const { block } = editor.getTextCursorPosition();
      const passage = getCursorQuery(editor);
      toast(
        t('Weaving it in…', {
          description: 'Toast while the LLM writes the outline point in',
        }),
        VariantType.INFO,
        { duration: 2000 },
      );
      try {
        const text = await weaveItem({
          provider: weaveSettings.provider,
          apiKey: weaveSettings.apiKey,
          model: weaveSettings.model,
          passage,
          item,
        });
        const paragraph = { type: 'paragraph', content: text };
        pull(
          item,
          item.kind === 'chart' ? [paragraph, ...item.blocks] : [paragraph],
          block.id,
        );
      } catch (error) {
        toast(
          `${t('Weave in failed:', {
            description: 'Toast prefix when the LLM call of weave in fails',
          })} ${error instanceof Error ? error.message : String(error)}`,
          VariantType.ERROR,
        );
      }
    },
    [editor, pull, t, toast, weaveSettings],
  );

  const onItemClick = useCallback(
    (row: PullMenuRow) => {
      const wantsWeave = wantsWeaveRef.current;
      wantsWeaveRef.current = false;
      if (row.type === 'section') {
        browse(row.context);
      } else if (row.type === 'back') {
        browse(null);
      } else if (row.type === 'upload') {
        useOutlinePullStore.getState().openSettings();
      } else if (wantsWeave && canWeave) {
        void weave(row.item);
      } else {
        pull(row.item);
      }
    },
    [browse, canWeave, pull, weave],
  );

  const context = useMemo(() => ({ status, canWeave }), [status, canWeave]);

  return (
    <PullMenuContext.Provider value={context}>
      {/* A menu per scope: its list and its selection start afresh */}
      <SuggestionMenuController
        key={scope ?? ''}
        triggerCharacter={OUTLINE_TRIGGER}
        getItems={getItems}
        suggestionMenuComponent={PullMenuList}
        onItemClick={onItemClick}
      />
    </PullMenuContext.Provider>
  );
};
