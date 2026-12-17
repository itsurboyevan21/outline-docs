import { Button, Modal, ModalSize } from '@gouvfr-lasuite/ui-components';
import { useTranslation } from 'react-i18next';

import { Box, ButtonCloseModal, Icon, Text } from '@/components';
import { useFeatures } from '@/docs/doc-workshop/hooks/useFeatures';

import { KitTab, useKitStore } from '../stores/useKitStore';

import { AgentTab } from './AgentTab';
import { ChartsTab } from './ChartsTab';
import { CheckTab } from './CheckTab';
import { LogosTab } from './LogosTab';
import { PublishTab } from './PublishTab';
import { ShelfTab } from './ShelfTab';
import { StyleTab } from './StyleTab';

/**
 * The writing kit: everything prepared for a post, kept behind the page.
 * It is opened on purpose, never by the editor.
 */
export const KitModal = ({
  docId,
  title,
}: {
  docId: string;
  title: string;
}) => {
  const { t } = useTranslation();
  const { tab: wantedTab, setTab, close } = useKitStore();
  const features = useFeatures();

  const allTabs: [KitTab, string][] = [
    ['shelf', t('Shelf', { description: 'Tab of the research shelf' })],
    ['charts', t('Charts', { description: 'Tab of the chart library' })],
    ['logos', t('Logos', { description: 'Tab of the logo bank' })],
    ['style', t('Style', { description: 'Tab of the style pack' })],
    ['agent', t('Agent', { description: 'Tab of the agent access' })],
    ['check', t('Check', { description: 'Tab of coverage and fact check' })],
    ['publish', t('Publish', { description: 'Tab of the Substack export' })],
  ];
  // A tab the writer turned off in the workshop is not part of their kit
  const tabs = allTabs.filter(([key]) => features.has(key));
  const tab = tabs.some(([key]) => key === wantedTab)
    ? wantedTab
    : tabs[0]?.[0];

  return (
    <Modal
      isOpen
      closeOnClickOutside
      onClose={close}
      hideCloseButton
      size={ModalSize.LARGE}
      aria-labelledby="modal-kit-title"
      title={
        <>
          <Text as="span" $margin="0" id="modal-kit-title" $size="h6">
            {t('Writing kit', {
              description: 'Title of the writing kit dialog',
            })}
          </Text>
          <Box $position="absolute" $css="top: 8px; right: 8px;">
            <ButtonCloseModal
              aria-label={t('Close the writing kit', {
                description: 'Accessible name of the close button of the kit',
              })}
              onClick={close}
            />
          </Box>
        </>
      }
    >
      <Box $gap="md" $margin={{ bottom: 'md' }}>
        <Box
          role="tablist"
          $direction="row"
          $gap="3xs"
          $wrap="wrap"
          aria-label={t('Sections of the writing kit', {
            description: 'Accessible name of the tabs of the writing kit',
          })}
        >
          {tabs.map(([key, label]) => (
            <Button
              key={key}
              role="tab"
              aria-selected={tab === key}
              size="small"
              color={tab === key ? 'brand' : 'neutral'}
              variant={tab === key ? 'primary' : 'tertiary'}
              onClick={() => setTab(key)}
            >
              {label}
            </Button>
          ))}
        </Box>
        <Box role="tabpanel">
          {tab === 'shelf' && <ShelfTab docId={docId} />}
          {tab === 'charts' && <ChartsTab docId={docId} />}
          {tab === 'logos' && <LogosTab />}
          {tab === 'style' && <StyleTab />}
          {tab === 'agent' && <AgentTab />}
          {tab === 'check' && <CheckTab docId={docId} />}
          {tab === 'publish' && <PublishTab title={title} />}
        </Box>
      </Box>
    </Modal>
  );
};

/** The button of the floating bar opening the writing kit. */
export const KitButton = () => {
  const { t } = useTranslation();
  const open = useKitStore((state) => state.open);
  const label = t('Writing kit: research shelf, charts, logos, checks', {
    description: 'Accessible name of the button opening the writing kit',
  });

  return (
    <Button
      size="small"
      color="neutral"
      variant="tertiary"
      aria-label={label}
      title={label}
      onClick={() => open()}
      icon={<Icon iconName="inventory_2" $size="24px" />}
    >
      {t('Kit', { description: 'Label of the writing kit button' })}
    </Button>
  );
};
