import { VariantType, useToastProvider } from '@gouvfr-lasuite/ui-components';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useUploadFile } from '@/docs/doc-editor/hook';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';
import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';
import { useOutline } from '@/docs/doc-outline/api/useOutline';
import { useWeaveSettingsStore } from '@/docs/doc-outline/stores/useOutlineStore';
import { OutlineItem } from '@/docs/doc-outline/types';
import {
  getCursorQuery,
  toEditorBlock,
} from '@/docs/doc-outline/utils/editorBridge';
import { blockText } from '@/docs/doc-outline/utils/outlineItems';
import { buildLexicalIndex, rankItems } from '@/docs/doc-outline/utils/rank';

import {
  activePack,
  appendTrail,
  createChart,
  errorMessage,
  loadLogos,
  loadStylePacks,
  refreshCharts,
  updateChart,
  useLogos,
  useShelf,
  useStylePacks,
  useTrail,
} from '../api/kit';
import { useKitSettingsStore } from '../stores/useKitStore';
import { Chart, ChartData } from '../types';
import {
  CHART_SYSTEM_PROMPT,
  buildChartPrompt,
  extractSvg,
  parseChartNote,
  pickDataset,
  prepareSvg,
} from '../utils/chartPrompt';
import { askLLM } from '../utils/llm';
import { embedFonts, svgToPng } from '../utils/renderChart';
import { tableToCsv } from '../utils/tabular';

/** Rows of a dataset handed to the chart maker. */
const MAX_CHART_ROWS = 400;
/** Below this keyword score, no outline point is tied to the passage. */
const MIN_POINT_SCORE = 0.35;

type Blocks = Parameters<DocsBlockNoteEditor['insertBlocks']>[0];

const placeholder = (text: string) =>
  [
    {
      type: 'paragraph',
      content: [{ type: 'text', text, styles: { italic: true } }],
    },
  ] as unknown as Blocks;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'chart';

const hasBlock = (editor: DocsBlockNoteEditor, id: string) => {
  try {
    return !!editor.getBlock(id);
  } catch {
    return false;
  }
};

interface MakeOptions {
  /** A chart of the library to redo, with a note or with fresh data. */
  redo?: Chart;
  note?: string;
  data?: ChartData;
}

/**
 * Makes charts without taking the writer out of their draft.
 *
 * A request reads the paragraph at the cursor, ties it to the outline point
 * and the dataset that fit it, and leaves a placeholder in the draft. The
 * writer keeps typing. The drawing comes from their own chart maker (their
 * API key with their skill, or their agent), and takes the place of the
 * placeholder when it is ready.
 */
export const useChartMaker = (docId: string) => {
  const { t } = useTranslation();
  const { toast } = useToastProvider();
  const queryClient = useQueryClient();
  const { editor } = useEditorStore();
  const { uploadFile } = useUploadFile(docId);
  const { data: outline } = useOutline(docId);
  const { data: sources } = useShelf(docId);
  const { data: logos } = useLogos();
  const { data: packs } = useStylePacks();
  const { data: trail } = useTrail(docId);

  /** Render a drawing and put it in the draft, in place of its placeholder. */
  const placeChart = useCallback(
    async (
      chart: Chart,
      rawSvg: string,
      placeholderId?: string,
      /** Image of the draft this drawing is a new version of. */
      replaces?: string,
    ) => {
      if (!editor) {
        return;
      }
      const bank = logos ?? (await loadLogos(queryClient));
      const prepared = prepareSvg(rawSvg, bank);
      const png = await svgToPng(
        await embedFonts(prepared),
        prepared.width,
        prepared.height,
      );
      const title = prepared.title || chart.title;
      const url = await uploadFile(
        new File([png], `${slug(title)}.png`, { type: 'image/png' }),
      );
      const saved = await updateChart(chart.id, {
        status: 'done',
        svg: prepared.svg,
        title,
        image_url: url,
        missing_logos: prepared.missingLogos,
        error: '',
      });
      void refreshCharts(queryClient);

      const image = [
        toEditorBlock({
          type: 'image',
          props: {
            url,
            name: title || 'chart',
            caption: '',
            showPreview: true,
          },
        }),
      ] as unknown as Blocks;

      let placedId: string | undefined;
      if (placeholderId && hasBlock(editor, placeholderId)) {
        placedId = editor.replaceBlocks([placeholderId], image)
          .insertedBlocks[0]?.id;
      }
      if (placedId) {
        if (replaces && hasBlock(editor, replaces)) {
          editor.removeBlocks([replaces]);
        }
        void appendTrail(queryClient, docId, [
          {
            block_ids: [placedId],
            kind: 'chart',
            ref: saved.id,
            label:
              title || t('Chart', { description: 'Fallback name of a chart' }),
            text: saved.data.rows?.length
              ? tableToCsv({
                  columns: saved.data.columns ?? [],
                  rows: saved.data.rows,
                })
              : saved.passage,
          },
        ]);
      } else {
        toast(
          t('Your chart is ready in the chart library.', {
            description:
              'Toast when a chart is done but its place in the draft is gone',
          }),
          VariantType.INFO,
        );
      }
      if (prepared.missingLogos.length) {
        toast(
          t('Not in your logo bank, left out of the chart: {{names}}', {
            names: prepared.missingLogos.join(', '),
            description: 'Toast listing logos a chart asked for and missed',
          }),
          VariantType.WARNING,
          { duration: 8000 },
        );
      }
    },
    [docId, editor, logos, queryClient, t, toast, uploadFile],
  );

  /** Give up on a request: free its spot in the draft and say why. */
  const failChart = useCallback(
    (
      chartId: string | undefined,
      error: unknown,
      placeholderId?: string,
      restore?: string,
    ) => {
      const reason = errorMessage(error);
      if (editor && placeholderId && hasBlock(editor, placeholderId)) {
        if (restore) {
          editor.replaceBlocks([placeholderId], [
            { type: 'paragraph', content: restore },
          ] as unknown as Blocks);
        } else {
          editor.removeBlocks([placeholderId]);
        }
      }
      if (chartId) {
        void updateChart(chartId, {
          status: 'failed',
          error: reason.slice(0, 2000),
        })
          .then(() => refreshCharts(queryClient))
          .catch(() => undefined);
      }
      toast(
        `${t('No chart this time:', {
          description: 'Toast prefix when a chart could not be made',
        })} ${reason}`,
        VariantType.ERROR,
        { duration: 10000 },
      );
    },
    [editor, queryClient, t, toast],
  );

  const makeChart = useCallback(
    async ({ redo, note: givenNote, data: givenData }: MakeOptions = {}) => {
      if (!editor) {
        return;
      }
      const { chartRoute, setPendingChart } = useKitSettingsStore.getState();
      const weave = useWeaveSettingsStore.getState();
      if (chartRoute === 'key' && !weave.apiKey) {
        toast(
          t(
            'Add your API key in the outline settings, or switch charts to your agent in the kit.',
            {
              description:
                'Toast when a chart is asked without any chart maker',
            },
          ),
          VariantType.WARNING,
          { duration: 8000 },
        );
        return;
      }

      const cursor = editor.getTextCursorPosition();
      const lineNote = redo ? null : parseChartNote(blockText(cursor.block));
      let note = givenNote ?? lineNote ?? '';
      let passage = redo?.passage ?? '';
      let previous = redo;
      /** Image of the draft the new drawing takes the place of. */
      let redone: string | undefined;

      if (!redo) {
        if (lineNote !== null) {
          // "chart: …" right under or right above a chart made here redoes
          // that chart; elsewhere it briefs a new chart for the paragraph above
          const above = cursor.prevBlock;
          const charts =
            queryClient.getQueryData<Chart[]>(['kit-charts']) ?? [];
          for (const neighbour of [above, cursor.nextBlock]) {
            if (neighbour?.type !== 'image') {
              continue;
            }
            const entry = trail?.entries.find(
              (candidate) =>
                candidate.kind === 'chart' &&
                candidate.block_ids.includes(neighbour.id),
            );
            previous = charts.find(
              (chart) =>
                chart.id === entry?.ref ||
                (!!chart.image_url && chart.image_url === neighbour.props.url),
            );
            if (previous) {
              redone = neighbour.id;
              break;
            }
          }
          passage = previous?.passage ?? (above ? blockText(above) : '');
        } else {
          passage = getCursorQuery(editor);
        }
      }
      if (!passage.trim() && !note.trim()) {
        toast(
          t('Write the paragraph first: the chart is drawn for it.', {
            description: 'Toast when a chart is asked on an empty line',
          }),
          VariantType.INFO,
        );
        return;
      }

      let point: OutlineItem | undefined;
      if (previous) {
        note ||= 'Redo this chart.';
      } else if (outline?.items.length) {
        const [best] = rankItems({
          items: outline.items,
          index: buildLexicalIndex(outline.items),
          query: passage,
          limit: 1,
        });
        point = best && best.score >= MIN_POINT_SCORE ? best.item : undefined;
      }

      const dataset = previous
        ? sources?.find((source) => source.id === previous?.shelf_source)
        : pickDataset(
            sources ?? [],
            `${passage} ${point?.text ?? ''} ${note}`,
            docId,
          );
      const data: ChartData =
        givenData ??
        (dataset
          ? {
              name: dataset.name,
              source: dataset.source,
              columns: dataset.columns,
              rows: dataset.rows.slice(0, MAX_CHART_ROWS),
            }
          : (previous?.data ?? {}));

      // Hold the spot, and let the writer go on
      const waiting = placeholder(
        chartRoute === 'agent'
          ? t('Chart requested from your agent…', {
              description:
                'Placeholder in the draft while an agent draws a chart',
            })
          : t('Chart on its way…', {
              description: 'Placeholder in the draft while a chart is drawn',
            }),
      );
      let placeholderId: string | undefined;
      let restore: string | undefined;
      if (lineNote !== null) {
        restore = blockText(cursor.block);
        placeholderId = editor.replaceBlocks([cursor.block.id], waiting)
          .insertedBlocks[0]?.id;
        if (placeholderId) {
          const [line] = editor.insertBlocks(
            [{ type: 'paragraph' }],
            placeholderId,
            'after',
          );
          editor.setTextCursorPosition(line.id, 'start');
        }
      } else {
        placeholderId = editor.insertBlocks(
          waiting,
          cursor.block.id,
          'after',
        )[0]?.id;
      }

      let chart: Chart | undefined;
      try {
        chart = await createChart({
          document: docId,
          shelf_source: dataset?.id ?? null,
          route: chartRoute,
          status: 'pending',
          title: previous?.title ?? '',
          passage: passage.slice(0, 20000),
          note: note.slice(0, 2000),
          outline_item_id: point?.id ?? previous?.outline_item_id ?? '',
          outline_item_text: (
            point?.text ??
            previous?.outline_item_text ??
            ''
          ).slice(0, 20000),
          data,
          svg: chartRoute === 'agent' ? (previous?.svg ?? '') : '',
        });
        void refreshCharts(queryClient);

        if (chartRoute === 'agent') {
          if (placeholderId) {
            setPendingChart(chart.id, docId, placeholderId, redone);
          }
          return;
        }

        const answer = await askLLM({
          provider: weave.provider,
          apiKey: weave.apiKey,
          model: weave.model,
          system: CHART_SYSTEM_PROMPT,
          prompt: buildChartPrompt({
            skill:
              activePack(packs ?? (await loadStylePacks(queryClient)))?.skill ??
              '',
            passage,
            outlinePoint: chart.outline_item_text,
            note,
            data,
            logos: logos ?? (await loadLogos(queryClient)),
            previousSvg: previous?.svg,
          }),
        });
        await placeChart(chart, extractSvg(answer), placeholderId, redone);
      } catch (error) {
        failChart(chart?.id, error, placeholderId, restore);
      }
    },
    [
      docId,
      editor,
      failChart,
      logos,
      outline,
      packs,
      placeChart,
      queryClient,
      sources,
      t,
      toast,
      trail,
    ],
  );

  /** Put a chart of the library in the draft, at the cursor. */
  const insertChart = useCallback(
    (chart: Chart) => {
      if (!editor || !chart.image_url) {
        return;
      }
      const { block } = editor.getTextCursorPosition();
      const [inserted] = editor.insertBlocks(
        [
          toEditorBlock({
            type: 'image',
            props: {
              url: chart.image_url,
              name: chart.title || 'chart',
              caption: '',
              showPreview: true,
            },
          }),
        ] as unknown as Blocks,
        block.id,
        'after',
      );
      if (inserted) {
        void appendTrail(queryClient, docId, [
          {
            block_ids: [inserted.id],
            kind: 'chart',
            ref: chart.id,
            label: chart.title,
            text: chart.data.rows?.length
              ? tableToCsv({
                  columns: chart.data.columns ?? [],
                  rows: chart.data.rows,
                })
              : chart.passage,
          },
        ]);
      }
    },
    [docId, editor, queryClient],
  );

  return { makeChart, placeChart, failChart, insertChart, canMake: !!editor };
};
