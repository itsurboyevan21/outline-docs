import { Button } from '@gouvfr-lasuite/ui-components';
import { type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';

import { LOGIN_URL } from '../conf';
import { useAuth } from '../hooks';

type ButtonLoginProps = ComponentProps<typeof Button>;

export const ButtonLogin = ({
  href = LOGIN_URL,
  children,
  ...props
}: ButtonLoginProps) => {
  const { t } = useTranslation();
  const { authenticated } = useAuth();

  if (authenticated) {
    return null;
  }

  return (
    <Button
      color="brand"
      size="small"
      variant="primary"
      className="--docs--button-login"
      {...props}
      href={href}
    >
      {children ?? t('Sign in', { description: 'Button to log in' })}
    </Button>
  );
};
