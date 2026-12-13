import { Button, ButtonElement } from '@gouvfr-lasuite/ui-components';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Icon } from '@/components';
import { useFocusStore } from '@/stores/useFocusStore';

import { useOutline } from '../api/useOutline';
import { useOutlineMatcher } from '../hooks/useOutlineMatcher';
import { useOutlinePullStore } from '../stores/useOutlineStore';

export const OUTLINE_PULL_SHORTCUT = 'Ctrl/⌘ + Shift + O';

/**
 * The button of the floating bar. Mounting it also warms up the matcher, so
 * the model is ready by the first pull.
 */
export const OutlinePullButton = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const { open } = useOutlinePullStore();
  const { addLastFocus } = useFocusStore();
  const buttonRef = useRef<ButtonElement>(null);
  const { data: outline } = useOutline(docId);
  useOutlineMatcher(outline);

  const label = t('Pull from outline ({{shortcut}})', {
    shortcut: OUTLINE_PULL_SHORTCUT,
    description: 'Accessible name of the button pulling an outline item',
  });

  return (
    <Button
      ref={buttonRef}
      size="small"
      color="neutral"
      variant="tertiary"
      aria-label={label}
      title={label}
      onClick={() => {
        addLastFocus(buttonRef.current);
        open();
      }}
      icon={<Icon iconName="playlist_add" $size="24px" />}
    >
      {t('Outline', { description: 'Label of the pull from outline button' })}
    </Button>
  );
};
