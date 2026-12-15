import { Button } from '@gouvfr-lasuite/ui-components';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';
import { useOutline } from '@/docs/doc-outline/api/useOutline';
import { OutlineBlock, OutlineItem } from '@/docs/doc-outline/types';
import { blockText } from '@/docs/doc-outline/utils/outlineItems';

import { useShelf, useTrail } from '../api/kit';
import { useKitStore } from '../stores/useKitStore';
import {
  CheckSource,
  DraftBlock,
  FigureStatus,
  checkFigures,
} from '../utils/factCheck';
import { tableToCsv } from '../utils/tabular';

import { Hint, Row, Section } from './kitUi';

const flatten = (blocks: OutlineBlock[]): DraftBlock[] =>
  blocks.flatMap((block) => [
    { id: block.id ?? '', text: blockText(block) },
    ...flatten(block.children ?? []),
  ]);

/**
 * Opened when the draft is done, never before: which points of the outline
 * were left out, and whether each figure of the draft traces to a source.
 */
export const CheckTab = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const { editor } = useEditorStore();
  const close = useKitStore((state) => state.close);
  const { data: outline } = useOutline(docId);
  const { data: sources } = useShelf(docId);
  const { data: trail } = useTrail(docId);
  const [openSection, setOpenSection] = useState<string | null>(null);

  const sections = useMemo(() => {
    const used = new Set(outline?.used_item_ids);
    const bySection = new Map<
      string,
      { used: number; unused: OutlineItem[] }
    >();
    for (const item of outline?.items ?? []) {
      const section = bySection.get(item.context) ?? { used: 0, unused: [] };
      if (used.has(item.id)) {
        section.used += 1;
      } else {
        section.unused.push(item);
      }
      bySection.set(item.context, section);
    }
    return [...bySection];
  }, [outline]);

  const figures = useMemo(() => {
    if (!editor) {
      return [];
    }
    const checkSources: CheckSource[] = [
      ...(outline?.items ?? []).map((item) => ({
        label: item.context || 'Outline',
        text: item.text,
      })),
      ...(sources ?? []).map((source) => ({
        label: source.name,
        text:
          source.kind === 'dataset' ? tableToCsv(source, 5000) : source.text,
      })),
    ];
    return checkFigures(
      flatten(editor.document as OutlineBlock[]).filter((block) => block.text),
      trail?.entries ?? [],
      checkSources,
    );
  }, [editor, outline, sources, trail]);

  const goTo = (blockId: string) => {
    close();
    setTimeout(() => {
      try {
        editor?.setTextCursorPosition(blockId, 'start');
        editor?.focus();
        document
          .querySelector(`[data-id="${CSS.escape(blockId)}"]`)
          ?.scrollIntoView({ block: 'center' });
      } catch {
        // The block was removed meanwhile
      }
    });
  };

  const statusLabels: Record<FigureStatus, string> = {
    traced: t('Traced', {
      description: 'Status of a figure pulled from a source holding it',
    }),
    found: t('In your sources', {
      description: 'Status of a typed figure that a source holds',
    }),
    unsourced: t('No source', {
      description: 'Status of a figure no source holds',
    }),
  };
  const statusColors: Record<FigureStatus, string> = {
    traced: 'var(--c--contextuals--content--semantic--success--tertiary)',
    found: 'var(--c--contextuals--content--semantic--info--tertiary)',
    unsourced: 'var(--c--contextuals--content--semantic--error--tertiary)',
  };
  const order: FigureStatus[] = ['unsourced', 'found', 'traced'];
  const sorted = [...figures].sort(
    (a, b) => order.indexOf(a.status) - order.indexOf(b.status),
  );
  const unsourced = figures.filter((figure) => figure.status === 'unsourced');

  return (
    <Box $gap="md">
      <Section
        title={t('Outline coverage', {
          description: 'Title of the outline coverage view',
        })}
        hint={t(
          'What you planned and did not use. Leaving a point out is a choice: this only makes it a deliberate one.',
          { description: 'Explanation of the outline coverage view' },
        )}
      >
        {!outline?.items.length && (
          <Hint>
            {t('This post has no outline.', {
              description: 'Coverage view without outline',
            })}
          </Hint>
        )}
        {sections.map(([context, section]) => (
          <Box key={context} $gap="3xs">
            <Row>
              <Text $size="sm" $flex="1">
                {context ||
                  t('Top of the outline', {
                    description:
                      'Name of the outline section holding the points above any heading',
                  })}
              </Text>
              <Text $size="xs" $variation="secondary">
                {t('{{used}} used, {{unused}} left out', {
                  used: section.used,
                  unused: section.unused.length,
                  description: 'Counts of used and unused points of a section',
                })}
              </Text>
              {section.unused.length > 0 && (
                <Button
                  size="nano"
                  variant="tertiary"
                  aria-expanded={openSection === context}
                  onClick={() =>
                    setOpenSection(openSection === context ? null : context)
                  }
                >
                  {openSection === context
                    ? t('Hide', { description: 'Button folding a list' })
                    : t('Show', { description: 'Button unfolding a list' })}
                </Button>
              )}
            </Row>
            {openSection === context &&
              section.unused.map((item) => (
                <Text
                  key={item.id}
                  as="p"
                  $size="xs"
                  $margin={{ all: '0', left: 'sm' }}
                >
                  {item.text.slice(0, 400) || item.kind}
                </Text>
              ))}
          </Box>
        ))}
      </Section>

      <Section
        title={t('Figures in the draft', {
          description: 'Title of the fact check',
        })}
        hint={t(
          '{{total}} figures, {{unsourced}} without a source. "Traced" was pulled from a source holding it. "In your sources" was typed by hand and matches a source, rounding included.',
          {
            total: figures.length,
            unsourced: unsourced.length,
            description: 'Summary and legend of the fact check',
          },
        )}
      >
        {sorted.map((figure, index) => (
          <Row key={`${figure.blockId}-${figure.figure}-${index}`}>
            <Box $flex="1" $css="min-width: 0;">
              <Text $size="sm">
                <strong>{figure.figure}</strong>
                {` — ${figure.excerpt}`}
              </Text>
              <Text $size="xs" $css={`color: ${statusColors[figure.status]};`}>
                {[statusLabels[figure.status], figure.source]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Box>
            <Button
              size="nano"
              variant="tertiary"
              onClick={() => goTo(figure.blockId)}
            >
              {t('Go to', {
                description: 'Button jumping to a place in the draft',
              })}
            </Button>
          </Row>
        ))}
      </Section>
    </Box>
  );
};
