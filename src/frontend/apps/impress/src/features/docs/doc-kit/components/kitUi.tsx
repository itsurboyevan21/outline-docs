import { VariantType, useToastProvider } from '@gouvfr-lasuite/ui-components';
import { PropsWithChildren, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Text } from '@/components';

import { errorMessage } from '../api/kit';

export const Section = ({
  title,
  hint,
  children,
}: PropsWithChildren<{ title: string; hint?: string }>) => (
  <Box $gap="xs">
    <Text as="h2" $size="sm" $weight="bold" $margin="0">
      {title}
    </Text>
    {hint && (
      <Text as="p" $size="xs" $variation="secondary" $margin="0">
        {hint}
      </Text>
    )}
    {children}
  </Box>
);

export const Row = ({ children }: PropsWithChildren) => (
  <Box
    $direction="row"
    $align="center"
    $gap="xs"
    $padding={{ vertical: '3xs', horizontal: 'xs' }}
    $radius="var(--c--globals--spacings--3xs)"
    $css={css`
      border: 1px solid var(--c--contextuals--border--surface--primary);
    `}
  >
    {children}
  </Box>
);

export const Hint = ({ children }: PropsWithChildren) => (
  <Text as="p" $size="xs" $variation="secondary" $margin="0">
    {children}
  </Text>
);

/** Run a task, and say so in a toast when it fails. */
export const useGuarded = () => {
  const { toast } = useToastProvider();
  const { t } = useTranslation();
  return useCallback(
    async (task: () => Promise<unknown>, done?: string) => {
      try {
        await task();
        if (done) {
          toast(done, VariantType.SUCCESS);
        }
        return true;
      } catch (error) {
        toast(
          `${t('That did not work:', {
            description: 'Toast prefix when an action of the writing kit fails',
          })} ${errorMessage(error)}`,
          VariantType.ERROR,
          { duration: 8000 },
        );
        return false;
      }
    },
    [t, toast],
  );
};

export const fileToDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unreadable file'));
    reader.readAsDataURL(file);
  });

export const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
