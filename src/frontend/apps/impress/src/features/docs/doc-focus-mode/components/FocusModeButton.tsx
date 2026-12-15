import { Button } from '@gouvfr-lasuite/ui-components';
import { useTranslation } from 'react-i18next';

import { useResponsiveStore } from '@/stores';

import { useFocusModeStore } from '../stores/useFocusModeStore';

import { PixelTreeIcon } from './PixelTreeIcon';

export const FocusModeButton = () => {
  const { t } = useTranslation();
  const isDesktop = useResponsiveStore((state) => state.isDesktop);
  const engage = useFocusModeStore((state) => state.engage);

  // The forest lives in the margins, and a phone has none
  if (!isDesktop) {
    return null;
  }

  const label = t('Engage focus mode', {
    description:
      'Button turning on the focus mode: full screen, dimmed interface, music and a forest around the page',
  });

  return (
    <Button
      size="small"
      onClick={engage}
      aria-label={label}
      title={label}
      color="neutral"
      variant="tertiary"
      data-testid="focus-mode-button"
      icon={<PixelTreeIcon width={20} height={20} />}
    />
  );
};
