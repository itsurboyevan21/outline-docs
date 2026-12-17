import { useTranslation } from 'react-i18next';

import { FeatureId } from '../packages';

/** The name of each feature of the first package, and what its switch covers. */
export const useFeatureTexts = (): Record<FeatureId, [string, string]> => {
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
