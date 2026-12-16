import { Button } from '@gouvfr-lasuite/ui-components';
import { useTranslation } from 'react-i18next';

import { Icon } from '@/components';
import { usePullSources } from '@/docs/doc-kit/hooks/usePullSources';

import { useOutlineMatcher } from '../hooks/useOutlineMatcher';
import { useOutlinePullStore } from '../stores/useOutlineStore';

/**
 * The button of the floating bar: it opens the hidden outline's settings
 * (upload, replace, LLM key). Pulling happens in the draft, with `+++`.
 * Mounting it also warms up the matcher, so the model is ready by then.
 */
export const OutlinePullButton = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const { openSettings } = useOutlinePullStore();
  const { pullable } = usePullSources(docId);
  useOutlineMatcher(pullable);

  const label = t(
    'Your hidden outline (type +++ in the draft to pull from it)',
    {
      description: 'Accessible name of the button opening the outline settings',
    },
  );

  return (
    <Button
      size="small"
      color="neutral"
      variant="tertiary"
      aria-label={label}
      title={label}
      onClick={openSettings}
      icon={<Icon iconName="playlist_add" $size="24px" />}
    >
      {t('Outline', { description: 'Label of the outline button' })}
    </Button>
  );
};
