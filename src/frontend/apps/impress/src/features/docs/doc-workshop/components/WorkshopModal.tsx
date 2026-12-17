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

import { useSaveWorkshopSettings } from '../api/workshop';
import { useWorkshopSettings } from '../hooks/useFeatures';
import { FeatureId, howEvanWrites } from '../packages';
import { useWorkshopStore } from '../stores/useWorkshopStore';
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
  const { t } = useTranslation();
  const guarded = useGuarded();
  const close = useWorkshopStore((state) => state.close);
  const settings = useWorkshopSettings();
  const { mutateAsync: save } = useSaveWorkshopSettings();
  const { chartRoute, setChartRoute } = useKitSettingsStore();
  const texts = useFeatureTexts();
  const importRef = useRef<HTMLInputElement>(null);

  const packageId = howEvanWrites.id;
  const packageOn = isPackageOn(settings, packageId);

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
        await save(setup.settings);
        if (setup.chart_route) {
          setChartRoute(setup.chart_route);
        }
      },
      t('Setup imported.', {
        description: 'Toast after importing a setup file',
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

        <Section
          title={t('How Evan writes', {
            description: 'Name of the built-in package of writing tools',
          })}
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
              onChange={() =>
                void guarded(() =>
                  save(withPackage(settings, packageId, !packageOn)),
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
                  disabled={!packageOn}
                  aria-label={name}
                  onChange={() =>
                    void guarded(() =>
                      save(
                        withFeature(
                          settings,
                          packageId,
                          feature.id,
                          !switchedOn,
                        ),
                      ),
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
            'Carry your switches to another account, or share them. Your style pack and logos have their own file, in the Style tab of the kit.',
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
              disabled={isDefaultSetup(settings)}
              onClick={() =>
                void guarded(
                  () => save({ ...settings, packages: {} }),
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
      </Box>
    </Modal>
  );
};

/** The button of the floating bar opening the workshop. */
export const WorkshopButton = () => {
  const { t } = useTranslation();
  const open = useWorkshopStore((state) => state.open);
  const label = t('Workshop: choose the writing tools you use', {
    description: 'Accessible name of the button opening the workshop',
  });

  return (
    <Button
      size="small"
      color="neutral"
      variant="tertiary"
      aria-label={label}
      title={label}
      onClick={open}
      icon={<Icon iconName="tune" $size="24px" />}
    />
  );
};
