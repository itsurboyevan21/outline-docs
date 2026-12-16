import { Button, Input, Select } from '@gouvfr-lasuite/ui-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';

import { useCharts, useDeleteChart, useShelf } from '../api/kit';
import { useChartMaker } from '../hooks/useChartMaker';
import { useKitSettingsStore, useKitStore } from '../stores/useKitStore';
import { Chart, ChartRoute } from '../types';
import { svgToDataUrl } from '../utils/renderChart';

import { Hint, Section, useGuarded } from './kitUi';

/**
 * The chart library: every chart made, with its data and its recipe, to put
 * back in a draft, redo with a note, or redraw when its data has changed.
 */
export const ChartsTab = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const close = useKitStore((state) => state.close);
  const { chartRoute, setChartRoute } = useKitSettingsStore();
  const { data: charts } = useCharts();
  const { data: sources } = useShelf(docId);
  const { mutateAsync: remove } = useDeleteChart();
  const { makeChart, insertChart, canMake } = useChartMaker(docId);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const redo = (chart: Chart, note: string, fresh = false) => {
    const source = sources?.find((entry) => entry.id === chart.shelf_source);
    close();
    void makeChart({
      redo: chart,
      note,
      data:
        fresh && source
          ? {
              name: source.name,
              source: source.source,
              columns: source.columns,
              rows: source.rows.slice(0, 400),
            }
          : undefined,
    });
  };

  return (
    <Box $gap="md">
      <Section
        title={t('Who draws your charts', {
          description: 'Title of the chart maker setting',
        })}
        hint={t(
          'Press Ctrl/⌘+Shift+G on the paragraph you are writing. A placeholder holds the spot while you keep typing. A line starting with "chart:" is a note to the chart maker, and under a chart it redoes that chart.',
          { description: 'How the chart hotkey works' },
        )}
      >
        <Select
          label={t('Chart maker', {
            description: 'Label of the chart maker setting',
          })}
          clearable={false}
          options={[
            {
              label: t('My API key (instant, billed by my provider)', {
                description: 'Chart maker option: the writer’s API key',
              }),
              value: 'key',
            },
            {
              label: t('My agent (drawn when my agent picks it up)', {
                description: 'Chart maker option: the writer’s agent',
              }),
              value: 'agent',
            },
          ]}
          value={chartRoute}
          onChange={(event) => setChartRoute(event.target.value as ChartRoute)}
        />
        <Hint>
          {t(
            'The look of a chart comes only from your chart skill (Style tab). The editor adds no styling.',
            { description: 'Where chart styling comes from' },
          )}
        </Hint>
      </Section>

      <Section
        title={t('Chart library', {
          description: 'Title of the chart library',
        })}
      >
        {!charts?.length && (
          <Hint>
            {t('No chart yet.', {
              description: 'Empty state of the chart library',
            })}
          </Hint>
        )}
        {charts?.map((chart) => (
          <Box
            key={chart.id}
            $gap="2xs"
            $padding="xs"
            $radius="var(--c--globals--spacings--3xs)"
            $css="border: 1px solid var(--c--contextuals--border--surface--primary);"
          >
            <Box $direction="row" $gap="xs" $align="flex-start">
              {chart.svg && (
                <img
                  src={svgToDataUrl(chart.svg)}
                  alt=""
                  style={{ width: 140, height: 'auto', flexShrink: 0 }}
                />
              )}
              <Box $flex="1" $css="min-width: 0;" $gap="3xs">
                <Text $size="sm" $weight="bold">
                  {chart.title ||
                    t('Untitled chart', {
                      description: 'Name of a chart without title',
                    })}
                </Text>
                <Text $size="xs" $variation="secondary">
                  {[
                    chart.status === 'pending'
                      ? t('Waiting for the chart maker', {
                          description: 'Status of a chart not drawn yet',
                        })
                      : chart.status === 'failed'
                        ? `${t('Failed:', { description: 'Status prefix of a failed chart' })} ${chart.error}`
                        : '',
                    chart.data.name,
                    chart.missing_logos.length
                      ? `${t('Missing logos:', { description: 'Prefix of the logos a chart could not find' })} ${chart.missing_logos.join(', ')}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text
                  $size="xs"
                  $variation="secondary"
                  $css="display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;"
                >
                  {chart.passage}
                </Text>
              </Box>
            </Box>
            <Input
              label={t('Note to redo it (e.g. bars, 2020 onward)', {
                description: 'Label of the note given to redo a chart',
              })}
              value={notes[chart.id] ?? ''}
              onChange={(event) =>
                setNotes({ ...notes, [chart.id]: event.target.value })
              }
            />
            <Box $direction="row" $gap="2xs" $wrap="wrap">
              <Button
                size="nano"
                disabled={!canMake || !chart.image_url}
                onClick={() => {
                  insertChart(chart);
                  close();
                }}
              >
                {t('Insert at cursor', {
                  description: 'Button putting a library chart in the draft',
                })}
              </Button>
              <Button
                size="nano"
                variant="secondary"
                disabled={!canMake || !chart.svg}
                onClick={() => redo(chart, notes[chart.id] ?? '')}
              >
                {t('Redo', { description: 'Button redoing a chart' })}
              </Button>
              <Button
                size="nano"
                variant="secondary"
                disabled={!canMake || !chart.svg || !chart.shelf_source}
                onClick={() =>
                  redo(
                    chart,
                    notes[chart.id] ||
                      'Same chart, redrawn with the updated data.',
                    true,
                  )
                }
              >
                {t('Redraw with current data', {
                  description:
                    'Button redrawing a chart from the current dataset',
                })}
              </Button>
              <Button
                size="nano"
                variant="tertiary"
                color="error"
                onClick={() => void guarded(() => remove(chart.id))}
              >
                {t('Remove', { description: 'Button removing an item' })}
              </Button>
            </Box>
          </Box>
        ))}
      </Section>
    </Box>
  );
};
