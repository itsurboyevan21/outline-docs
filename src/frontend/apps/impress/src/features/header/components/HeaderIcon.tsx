import { css } from 'styled-components';

import IconDocs from '@/assets/icons/icon-docs.svg';
import { Box } from '@/components/Box';
import { PRODUCT_NAME } from '@/core/brand';

import { useHideOnScroll } from '../hooks/useHideOnScroll';

export const HeaderIcon = () => {
  const isVisible = useHideOnScroll();

  return (
    <Box
      $width="32px"
      $height="32px"
      $css={css`
        transition: transform 0.3s ease-in-out;
        ${
          isVisible
            ? css`
                transform: translateY(0);
              `
            : css`
                transform: translateY(-300%);
              `
        }
      `}
    >
      <IconDocs
        role="img"
        width={32}
        height={32}
        aria-label={`${PRODUCT_NAME} icon`}
      />
    </Box>
  );
};
