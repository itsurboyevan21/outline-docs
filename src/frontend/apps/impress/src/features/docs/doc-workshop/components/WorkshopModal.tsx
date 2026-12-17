import {
  Button,
  Modal,
  ModalSize,
  Switch,
} from '@gouvfr-lasuite/ui-components';
import { ChangeEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, ButtonCloseModal, Icon, Text } from '@/components';
import {
  Hint,
  Row,
  Section,
  download,
  useGuarded,
} from '@/docs/doc-kit/components/kitUi';
import { useKitSettingsStore } from '@/docs/doc-kit/stores/useKitStore';

import {
  useRevertWorkshopChange,
  useSaveWorkshopSettings,
  useWorkshopChanges,
} from '../api/workshop';
import {
  useSafeMode,
  useSavedWorkshopSettings,
  useWorkshopSettings,
} from '../hooks/useFeatures';
import { FeatureId, howEvanWrites } from '../packages';
import {
  useWorkshopSessionStore,
  useWorkshopStore,
} from '../stores/useWorkshopStore';
import { WorkshopChange } from '../types';
import {
  buildSetupFile,
  isDefaultSetup,
  isFeatureOn,
  isFeatureSwitchedOn,
  isPackageOn,
  parseSetupFile,
  withFeature,
  withPackage,
} from '../utils/profile';

/** The entries of the history listed in the workshop. */
const HISTORY_SHOWN = 30;

const useFeatureTexts = (): Record<FeatureId, [string, string]> => {
  const { t } = useTranslation();
  return {
    pull: [
      t('Hidden outline and +++', {
        description: 'Name of the outline feature in the workshop',
      }),
      t(
        'The Outline button, and pulling points into the draft with +++ or the slash menu.',
        { description: 'What the outline feature covers' },
      ),
    ],
    shelf: [
      t('Research shelf', {
        description: 'Name of the shelf feature in the workshop',
      }),
      t(
        'Datasets and research documents of a post, and their figures in +++.',
        { description: 'What the shelf feature covers' },
      ),
    ],
    charts: [
      t('Charts', {
        description: 'Name of the chart feature in the workshop',
      }),
      t(
        'The chart hotkey, the chart item of the slash menu and the chart library.',
        { description: 'What the chart feature covers' },
      ),
    ],
    logos: [
      t('Logo bank', {
        description: 'Name of the logo feature in the workshop',
      }),
      t('The logos your charts can draw from.', {
        description: 'What the logo feature covers',
      }),
    ],
    style: [
      t('Style pack', {
        description: 'Name of the style feature in the workshop',
      }),
      t('Your chart skill and your post template.', {
        description: 'What the style feature covers',
      }),
    ],
    agent: [
      t('Agent access', {
        description: 'Name of the agent feature in the workshop',
      }),
      t('The tab where you create tokens for your own agent.', {
        description: 'What the agent feature covers',
      }),
    ],
    check: [
      t('Checks', {
        description: 'Name of the check feature in the workshop',
      }),
      t('Outline coverage and the sources of the figures of a draft.', {
        description: 'What the check feature covers',
      }),
    ],
    publish: [
      t('Publishing', {
        description: 'Name of the publish feature in the workshop',
      }),
      t('The Substack hand-off and the paywall marker.', {
        description: 'What the publish feature covers',
      }),
    ],
  };
};

/**
 * The workshop: where a writer bends the editor to how they work. For now a
 * list of switches, one per writing tool, and the setup as a file.
 */
export const WorkshopModal = () => {
  const { t, i18n } = useTranslation();
  const guarded = useGuarded();
  const close = useWorkshopStore((state) => state.close);
  const settings = useWorkshopSettings();
  const savedSettings = useSavedWorkshopSettings();
  const { mutateAsync: save } = useSaveWorkshopSettings();
  const { mutateAsync: revert } = useRevertWorkshopChange();
  const { data: changes } = useWorkshopChanges();
  const { trial, startTrial, endTrial, setSafeMode } =
    useWorkshopSessionStore();
  const safeMode = useSafeMode();
  const locale = i18n.language;
  const { chartRoute, setChartRoute } = useKitSettingsStore();
  const texts = useFeatureTexts();
  const importRef = useRef<HTMLInputElement>(null);

  const packageId = howEvanWrites.id;
  const packageOn = isPackageOn(settings, packageId);
  const packageName = t('How Evan writes', {
    description: 'Name of the built-in package of writing tools',
  });
  // While a setup is being tried, it is kept or dropped as a whole
  const locked = !!trial;

  const toggled = (name: string, on: boolean) =>
    on
      ? t('Turned {{name}} on', {
          description: 'History entry: a tool or a package was turned on',
          name,
        })
      : t('Turned {{name}} off', {
          description: 'History entry: a tool or a package was turned off',
          name,
        });

  const describe = (change: WorkshopChange) => {
    if (change.kind === 'undo') {
      return t('Undid #{{number}}: {{summary}}', {
        description: 'History entry: an earlier change was undone',
        number: change.target_number,
        summary: change.summary,
      });
    }
    if (change.kind === 'restore') {
      return t('Went back to the setup of #{{number}}', {
        description:
          'History entry: the setup of an earlier entry was restored',
        number: change.target_number,
      });
    }
    return change.summary;
  };

  const handleExport = () =>
    download(
      'my-setup.docs-setup.json',
      new Blob(
        [JSON.stringify(buildSetupFile(settings, chartRoute), null, 2)],
        { type: 'application/json' },
      ),
    );

  const handleImport = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    void guarded(
      async () => {
        const setup = parseSetupFile(await file.text());
        startTrial({
          settings: { ...savedSettings, ...setup.settings },
          summary: t('Imported the setup {{file}}', {
            description: 'History entry: a setup file was imported',
            file: file.name,
          }),
        });
        if (setup.chart_route) {
          setChartRoute(setup.chart_route);
        }
      },
      t('You are trying this setup. Keep it or drop it in the workshop.', {
        description: 'Toast after loading a setup file to try',
      }),
    );
  };

  return (
    <Modal
      isOpen
      closeOnClickOutside
      onClose={close}
      hideCloseButton
      size={ModalSize.MEDIUM}
      aria-labelledby="modal-workshop-title"
      title={
        <>
          <Text as="span" $margin="0" id="modal-workshop-title" $size="h6">
            {t('Workshop', {
              description: 'Title of the workshop dialog',
            })}
          </Text>
          <Box $position="absolute" $css="top: 8px; right: 8px;">
            <ButtonCloseModal
              aria-label={t('Close the workshop', {
                description:
                  'Accessible name of the close button of the workshop',
              })}
              onClick={close}
            />
          </Box>
        </>
      }
    >
      <Box $gap="md" $margin={{ bottom: 'md' }}>
        <Hint>
          {t(
            'Turn off what you do not use. A tool that is off disappears from the bar, the menus and the shortcuts. Nothing you made with it is deleted.',
            { description: 'Introduction of the workshop dialog' },
          )}
        </Hint>

        {safeMode && (
          <Row>
            <Box $flex="1" $gap="3xs">
              <Text $size="sm" $weight="bold">
                {t('Safe mode is on', {
                  description: 'Title of the safe mode notice',
                })}
              </Text>
              <Hint>
                {t(
                  'Every package is off in this tab, whatever the switches say. Your setup is untouched.',
                  { description: 'Explanation of the safe mode notice' },
                )}
              </Hint>
            </Box>
            <Button size="small" onClick={() => setSafeMode(false)}>
              {t('Leave safe mode', {
                description: 'Button ending safe mode',
              })}
            </Button>
          </Row>
        )}

        {trial && (
          <Row>
            <Box $flex="1" $gap="3xs">
              <Text $size="sm" $weight="bold">
                {t('You are trying a change', {
                  description: 'Title of the notice of a setup being tried',
                })}
              </Text>
              <Hint>
                {t(
                  '{{summary}}. It is on in this tab only, until you keep it.',
                  {
                    description: 'Explanation of a setup being tried',
                    summary: trial.summary,
                  },
                )}
              </Hint>
            </Box>
            <Button
              size="small"
              onClick={() =>
                void guarded(async () => {
                  await save(trial);
                  endTrial();
                })
              }
            >
              {t('Keep', { description: 'Button keeping the change tried' })}
            </Button>
            <Button size="small" variant="secondary" onClick={endTrial}>
              {t('Drop', { description: 'Button dropping the change tried' })}
            </Button>
          </Row>
        )}

        <Section
          title={packageName}
          hint={t('The writing tools this editor ships with.', {
            description: 'Description of the built-in package',
          })}
        >
          <Row>
            <Box $flex="1">
              <Text $size="sm" $weight="bold">
                {t('All of these tools', {
                  description: 'Label of the switch of a whole package',
                })}
              </Text>
            </Box>
            <Switch
              checked={packageOn}
              aria-label={t('Turn every tool of this package on or off', {
                description: 'Accessible name of the switch of a package',
              })}
              disabled={locked}
              onChange={() =>
                void guarded(() =>
                  save({
                    settings: withPackage(settings, packageId, !packageOn),
                    summary: toggled(packageName, !packageOn),
                  }),
                )
              }
            />
          </Row>
          {howEvanWrites.features.map((feature) => {
            const [name, description] = texts[feature.id];
            const switchedOn = isFeatureSwitchedOn(
              settings,
              packageId,
              feature.id,
            );
            const missing =
              'requires' in feature
                ? feature.requires.filter(
                    (required) => !isFeatureOn(settings, packageId, required),
                  )
                : [];
            return (
              <Row key={feature.id}>
                <Box $flex="1" $gap="3xs">
                  <Text $size="sm" $weight="bold">
                    {name}
                  </Text>
                  <Hint>{description}</Hint>
                  {packageOn && switchedOn && missing.length > 0 && (
                    <Hint>
                      {t('Off for now: it needs {{names}}.', {
                        description:
                          'Shown under a feature whose requirement is off',
                        names: missing
                          .map((required) => texts[required][0])
                          .join(', '),
                      })}
                    </Hint>
                  )}
                </Box>
                <Switch
                  checked={switchedOn}
                  disabled={!packageOn || locked}
                  aria-label={name}
                  onChange={() =>
                    void guarded(() =>
                      save({
                        settings: withFeature(
                          settings,
                          packageId,
                          feature.id,
                          !switchedOn,
                        ),
                        summary: toggled(name, !switchedOn),
                      }),
                    )
                  }
                />
              </Row>
            );
          })}
        </Section>

        <Section
          title={t('Your setup as a file', {
            description: 'Title of the setup export section',
          })}
          hint={t(
            'Carry your switches to another account, or share them. A setup you import is tried first: nothing is saved until you keep it. Your style pack and logos have their own file, in the Style tab of the kit.',
            { description: 'Hint of the setup export section' },
          )}
        >
          <Box $direction="row" $gap="xs" $wrap="wrap">
            <Button size="small" variant="secondary" onClick={handleExport}>
              {t('Export my setup', {
                description: 'Button downloading the setup file',
              })}
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={locked}
              onClick={() => importRef.current?.click()}
            >
              {t('Import a setup', {
                description: 'Button loading a setup file',
              })}
            </Button>
            <Button
              size="small"
              variant="tertiary"
              color="neutral"
              disabled={isDefaultSetup(settings) || locked}
              onClick={() =>
                void guarded(
                  () =>
                    save({
                      settings: { ...settings, packages: {} },
                      summary: t('Went back to the defaults', {
                        description: 'History entry: the setup was reset',
                      }),
                    }),
                  t('Everything is back on.', {
                    description: 'Toast after resetting the setup',
                  }),
                )
              }
            >
              {t('Back to the defaults', {
                description: 'Button turning every tool back on',
              })}
            </Button>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={handleImport}
              aria-label={t('Setup file to import', {
                description: 'Accessible name of the setup file input',
              })}
            />
          </Box>
        </Section>

        <Section
          title={t('History', {
            description: 'Title of the history of changes of the workshop',
          })}
          hint={t(
            'Every change to your setup, newest first. Undo takes one change back and leaves the later ones. Go back here returns the whole setup to how that change left it.',
            { description: 'Hint of the history of the workshop' },
          )}
        >
          {!changes?.length && (
            <Hint>
              {t('Nothing changed yet.', {
                description: 'Shown when the history of the workshop is empty',
              })}
            </Hint>
          )}
          {changes?.slice(0, HISTORY_SHOWN).map((change, index) => (
            <Row key={change.id}>
              <Box $flex="1" $gap="3xs">
                <Text $size="sm">
                  #{change.number} {describe(change)}
                </Text>
                <Hint>
                  {new Date(change.created_at).toLocaleString(locale, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  {change.source !== 'writer' &&
                    ` · ${
                      change.source === 'agent'
                        ? t('by your agent', {
                            description: 'Author of a change: the agent',
                          })
                        : t('by a package', {
                            description: 'Author of a change: a package',
                          })
                    }`}
                </Hint>
              </Box>
              <Button
                size="small"
                variant="secondary"
                disabled={locked}
                aria-label={t('Undo change #{{number}}', {
                  description: 'Accessible name of the undo button of a change',
                  number: change.number,
                })}
                onClick={() =>
                  void guarded(() => revert({ id: change.id, action: 'undo' }))
                }
              >
                {t('Undo', { description: 'Button undoing one change' })}
              </Button>
              {index > 0 && (
                <Button
                  size="small"
                  variant="tertiary"
                  color="neutral"
                  disabled={locked}
                  aria-label={t('Go back to the setup of #{{number}}', {
                    description:
                      'Accessible name of the restore button of a change',
                    number: change.number,
                  })}
                  onClick={() =>
                    void guarded(() =>
                      revert({ id: change.id, action: 'restore' }),
                    )
                  }
                >
                  {t('Go back here', {
                    description: 'Button restoring the setup of a change',
                  })}
                </Button>
              )}
            </Row>
          ))}
        </Section>

        {!safeMode && (
          <Section
            title={t('Safe mode', {
              description: 'Title of the safe mode section',
            })}
            hint={t(
              'If the editor ever misbehaves after a change, safe mode starts it with every package off, in this tab only. You can also add ?safe-mode=1 to the address.',
              { description: 'Hint of the safe mode section' },
            )}
          >
            <Box $direction="row">
              <Button
                size="small"
                variant="secondary"
                onClick={() => setSafeMode(true)}
              >
                {t('Start safe mode', {
                  description: 'Button starting safe mode',
                })}
              </Button>
            </Box>
          </Section>
        )}
      </Box>
    </Modal>
  );
};

/** The button of the floating bar opening the workshop. */
export const WorkshopButton = () => {
  const { t } = useTranslation();
  const open = useWorkshopStore((state) => state.open);
  const isTrying = useWorkshopSessionStore((state) => !!state.trial);
  const safeMode = useSafeMode();
  const label = t('Workshop: choose the writing tools you use', {
    description: 'Accessible name of the button opening the workshop',
  });
  // What is unusual about this tab stays in sight, one click from its way out
  const state = safeMode
    ? t('Safe mode', {
        description: 'Label of the workshop button in safe mode',
      })
    : isTrying
      ? t('Trying a change', {
          description: 'Label of the workshop button while a setup is tried',
        })
      : undefined;

  return (
    <Button
      size="small"
      color="neutral"
      variant="tertiary"
      aria-label={label}
      title={label}
      onClick={open}
      icon={<Icon iconName="tune" $size="24px" />}
    >
      {state}
    </Button>
  );
};
