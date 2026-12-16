import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';

import { getChart, refreshCharts } from '../api/kit';
import { useKitSettingsStore } from '../stores/useKitStore';

import { useChartMaker } from './useChartMaker';

export const isChartShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  event.shiftKey &&
  !event.altKey &&
  event.code === 'KeyG';

const CHART_EVENT = 'docs-kit-chart';

/** Ask for the chart of the paragraph at the cursor, from a menu. */
export const requestChart = () =>
  document.dispatchEvent(new CustomEvent(CHART_EVENT));

/** How often an agent is asked whether it has answered. */
const AGENT_POLL_MS = 6000;

/**
 * Ctrl/Cmd+Shift+G, while writing, asks for the chart of the paragraph at
 * the cursor. Also watches the requests handed to the writer's agent, and
 * places its drawings when they come in, even after the post was reopened.
 */
export const useChartHotkey = (
  editor: DocsBlockNoteEditor | undefined,
  docId: string,
  enabled: boolean,
) => {
  const queryClient = useQueryClient();
  const maker = useChartMaker(docId);
  const makerRef = useRef(maker);
  makerRef.current = maker;

  useEffect(() => {
    if (!editor || !enabled) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isChartShortcut(event) || !editor.isFocused()) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      void makerRef.current.makeChart();
    };
    const handleRequest = () => void makerRef.current.makeChart();
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener(CHART_EVENT, handleRequest);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener(CHART_EVENT, handleRequest);
    };
  }, [editor, enabled]);

  const pendingCount = useKitSettingsStore(
    (state) =>
      Object.values(state.pendingCharts).filter(
        (pending) => pending.docId === docId,
      ).length,
  );

  useEffect(() => {
    if (!editor || !enabled || !pendingCount) {
      return;
    }
    const busy = new Set<string>();
    const check = async () => {
      const { pendingCharts, clearPendingChart } =
        useKitSettingsStore.getState();
      for (const [chartId, pending] of Object.entries(pendingCharts)) {
        if (pending.docId !== docId || busy.has(chartId)) {
          continue;
        }
        busy.add(chartId);
        try {
          const chart = await getChart(chartId);
          if (chart.status === 'done' && chart.svg) {
            clearPendingChart(chartId);
            try {
              await makerRef.current.placeChart(
                chart,
                chart.svg,
                pending.blockId,
                pending.replaces,
              );
            } catch (error) {
              makerRef.current.failChart(chartId, error, pending.blockId);
            }
          } else if (chart.status === 'failed') {
            clearPendingChart(chartId);
            makerRef.current.failChart(
              undefined,
              new Error(chart.error),
              pending.blockId,
            );
            void refreshCharts(queryClient);
          }
        } catch (error) {
          // Deleted meanwhile: stop waiting for it
          if ((error as { status?: number }).status === 404) {
            clearPendingChart(chartId);
          }
        } finally {
          busy.delete(chartId);
        }
      }
    };
    void check();
    const timer = setInterval(() => void check(), AGENT_POLL_MS);
    return () => clearInterval(timer);
  }, [docId, editor, enabled, pendingCount, queryClient]);
};
