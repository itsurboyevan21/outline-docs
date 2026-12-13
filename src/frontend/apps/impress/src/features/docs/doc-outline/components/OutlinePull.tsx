import {
  Button,
  VariantType,
  useToastProvider,
} from '@gouvfr-lasuite/ui-components';
import { announce } from '@react-aria/live-announcer';
import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, ButtonCloseModal, Card, Icon, Text } from '@/components';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';
import { useFocusStore } from '@/stores/useFocusStore';
import { isSafeUrl } from '@/utils/url';

import { useMarkOutlineItemUsed, useOutline } from '../api/useOutline';
import { useOutlineMatcher } from '../hooks/useOutlineMatcher';
import {
  useOutlinePullStore,
  useWeaveSettingsStore,
} from '../stores/useOutlineStore';
import { OutlineItem, OutlineItemKind } from '../types';
import { getCursorQuery, insertBlocksAtCursor } from '../utils/editorBridge';
import { itemPreview } from '../utils/outlineItems';
import { RankedItem } from '../utils/rank';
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
 * The picker opened by the "Pull from outline" button: the best match for
 * the paragraph at the cursor first, the runners-up below. Enter inserts the
 * highlighted item, Alt+Enter weaves it in with the writer's own LLM.
 */
export const OutlinePull = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const { toast } = useToastProvider();
  const { editor } = useEditorStore();
  const { close, openCount, openSettings } = useOutlinePullStore();
  const { restoreFocus } = useFocusStore();
  const { data: outline, isLoading } = useOutline(docId);
  const { rank, rankNow, status } = useOutlineMatcher(outline);
  const { mutate: markUsed } = useMarkOutlineItemUsed(docId);
  const weaveSettings = useWeaveSettingsStore();
  const canWeave = !!weaveSettings.apiKey;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<RankedItem[]>([]);
  const [active, setActive] = useState(0);
  const [isWeaving, setIsWeaving] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Read the cursor once per opening: the editor loses focus to the picker
  useEffect(() => {
    if (!editor) {
      return;
    }
    setQuery(getCursorQuery(editor));
    setActive(0);
  }, [editor, openCount]);

  useEffect(() => {
    if (!outline) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setResults(rankNow(query));
    void rank(query).then((ranked) => {
      if (!cancelled) {
        setResults(ranked);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [outline, query, rank, rankNow]);

  useEffect(() => {
    listRef.current?.focus();
  }, [openCount, outline]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleClose = () => {
    abortRef.current?.abort();
    close();
    if (editor) {
      // Back to the sentence being written, once the picker is gone
      requestAnimationFrame(() => editor.focus());
    } else {
      restoreFocus();
    }
  };

  const pull = (item: OutlineItem, blocks = item.blocks) => {
    if (!editor) {
      return;
    }
    close();
    insertBlocksAtCursor(editor, blocks);
    markUsed(item.id);
    announce(
      t('Pulled from your outline', {
        description:
          'Screen reader announcement after inserting an outline item',
      }),
      'polite',
    );
  };

  const weave = async (item: OutlineItem) => {
    if (!canWeave) {
      openSettings();
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsWeaving(true);
    try {
      const text = await weaveItem({
        provider: weaveSettings.provider,
        apiKey: weaveSettings.apiKey,
        model: weaveSettings.model,
        passage: query,
        item,
        signal: controller.signal,
      });
      const paragraph = { type: 'paragraph', content: text };
      pull(
        item,
        item.kind === 'chart' ? [paragraph, ...item.blocks] : [paragraph],
      );
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      toast(
        `${t('Weave in failed:', {
          description: 'Toast prefix when the LLM call of weave in fails',
        })} ${error instanceof Error ? error.message : String(error)}`,
        VariantType.ERROR,
      );
    } finally {
      setIsWeaving(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      handleClose();
      return;
    }
    if (!results.length) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index - 1 + results.length) % results.length);
    } else if (event.key === 'Enter' && !isWeaving) {
      event.preventDefault();
      const item = results[active]?.item;
      if (item) {
        if (event.altKey) {
          void weave(item);
        } else {
          pull(item);
        }
      }
    }
  };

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
        : status === 'ready'
          ? t('Smart matching', {
              description: 'Status of the outline matcher when ready',
            })
          : '';

  const activeItem = results[active]?.item;

  return (
    // Laid over the page: opening the picker must not move the text being written
    <Box $css="height: 40px;">
      <Card
        role="dialog"
        aria-label={t('Pull from outline', {
          description: 'Accessible name of the outline picker',
        })}
        onKeyDown={handleKeyDown}
        $radius="var(--c--globals--spacings--xs)"
        $width="min(520px, calc(100vw - 2rem))"
        $padding="none"
        $css={css`
          position: absolute;
          top: 0;
          right: 0;
          box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.12);
        `}
      >
        <Box
          $direction="row"
          $align="center"
          $justify="space-between"
          $padding={{ vertical: '3xs', horizontal: 'xs' }}
          $gap="xs"
        >
          <Text $weight="bold" $size="sm">
            {t('Pull from outline', {
              description: 'Title of the outline picker',
            })}
          </Text>
          <Box $direction="row" $align="center" $gap="3xs">
            {statusLabel && (
              <Text $size="xs" $variation="secondary" aria-live="polite">
                {statusLabel}
              </Text>
            )}
            <Button
              size="small"
              color="neutral"
              variant="tertiary"
              onClick={openSettings}
              aria-label={t('Outline settings', {
                description: 'Button opening the outline settings',
              })}
              icon={<Icon iconName="settings" $size="18px" />}
            />
            <ButtonCloseModal
              size="small"
              onClick={handleClose}
              aria-label={t('Close the outline picker', {
                description:
                  'Accessible name of the close button of the picker',
              })}
            />
          </Box>
        </Box>

        {!isLoading && !outline?.items.length && (
          <Box $padding="sm" $gap="xs">
            <Text $size="sm">
              {t(
                'Upload your outline once. It stays hidden while you write, and this button pulls the right point back in when you need it.',
                { description: 'Empty state of the outline picker' },
              )}
            </Text>
            <Button size="small" onClick={openSettings}>
              {t('Upload an outline', {
                description: 'Button opening the outline upload dialog',
              })}
            </Button>
          </Box>
        )}

        {!!outline?.items.length && (
          <>
            <Box
              as="ul"
              ref={listRef}
              role="listbox"
              tabIndex={0}
              aria-label={t('Matching outline items', {
                description: 'Accessible name of the list of outline matches',
              })}
              aria-activedescendant={
                activeItem ? `outline-match-${activeItem.id}` : undefined
              }
              $margin="none"
              $padding={{ horizontal: '3xs', bottom: '3xs' }}
              $css={css`
                list-style: none;
                max-height: min(60vh, 480px);
                overflow-y: auto;
                outline: none;
              `}
            >
              {results.map(({ item, used }, index) => {
                const isActive = index === active;
                const imageUrl = item.kind === 'chart' ? chartUrl(item) : '';
                return (
                  <Box
                    as="li"
                    key={item.id}
                    id={`outline-match-${item.id}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pull(item)}
                    $direction="row"
                    $gap="xs"
                    $padding="xs"
                    $radius="var(--c--globals--spacings--3xs)"
                    $css={css`
                      cursor: pointer;
                      opacity: ${used ? 0.6 : 1};
                      background: ${
                        isActive
                          ? 'var(--c--contextuals--background--semantic--neutral--tertiary)'
                          : 'transparent'
                      };
                    `}
                  >
                    <Icon
                      iconName={KIND_ICONS[item.kind]}
                      $size="18px"
                      $theme="brand"
                      aria-label={kindLabels[item.kind]}
                    />
                    <Box $flex="1" $gap="3xs" $css="min-width: 0;">
                      {imageUrl && (
                        <img
                          src={imageUrl}
                          alt=""
                          style={{
                            maxHeight: index === 0 ? 120 : 48,
                            maxWidth: '100%',
                            objectFit: 'contain',
                            alignSelf: 'flex-start',
                          }}
                        />
                      )}
                      <Text
                        $size="sm"
                        $css={css`
                          display: -webkit-box;
                          -webkit-line-clamp: ${index === 0 ? 4 : 2};
                          -webkit-box-orient: vertical;
                          overflow: hidden;
                        `}
                      >
                        {itemPreview(item, index === 0 ? 400 : 160) ||
                          kindLabels[item.kind]}
                      </Text>
                      <Text $size="xs" $variation="secondary">
                        {[
                          index === 0
                            ? t('Best match', {
                                description: 'Tag of the top outline match',
                              })
                            : '',
                          used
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
              })}
            </Box>
            <Box
              $direction="row"
              $align="center"
              $justify="space-between"
              $gap="xs"
              $padding={{ vertical: '3xs', horizontal: 'xs' }}
              $css={css`
                border-top: 1px solid
                  var(--c--contextuals--border--surface--primary);
              `}
            >
              <Text $size="xs" $variation="secondary">
                {t('↑↓ choose · Enter insert · Alt+Enter weave in', {
                  description: 'Keyboard hints of the outline picker',
                })}
              </Text>
              <Box $direction="row" $gap="3xs">
                <Button
                  size="small"
                  variant="secondary"
                  disabled={!activeItem || isWeaving}
                  onClick={() => activeItem && void weave(activeItem)}
                  title={
                    canWeave
                      ? undefined
                      : t('Add your own API key in the settings to weave in', {
                          description: 'Tooltip of a disabled weave in button',
                        })
                  }
                >
                  {isWeaving
                    ? t('Weaving…', {
                        description: 'Weave in button while the LLM writes',
                      })
                    : t('Weave in', {
                        description:
                          'Button asking the LLM to write the item into the draft',
                      })}
                </Button>
                <Button
                  size="small"
                  disabled={!activeItem || isWeaving}
                  onClick={() => activeItem && pull(activeItem)}
                >
                  {t('Insert', {
                    description: 'Button inserting the outline item as is',
                  })}
                </Button>
              </Box>
            </Box>
          </>
        )}
      </Card>
    </Box>
  );
};
