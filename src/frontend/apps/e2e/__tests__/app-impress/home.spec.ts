import { expect, test } from '@playwright/test';

import { overrideConfig } from './utils-common';

test.describe('Home page', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('checks all the elements are visible', async ({ page }) => {
    await page.goto('/docs/');

    // Check header content
    const header = page.locator('header').first();
    const footer = page.locator('footer').first();
    await expect(header).toBeVisible();

    const languageButton = page.getByRole('button', {
      name: /Language|Select language/,
    });
    await expect(languageButton).toBeVisible();

    await expect(header.getByTestId('header-icon-docs')).toBeVisible();

    // Check the titles
    const h2 = page.locator('h2');
    await expect(
      h2.getByText('Collaborative writing, Simplified.'),
    ).toBeVisible();
    await expect(
      h2.getByText('An uncompromising writing experience.'),
    ).toBeVisible();
    await expect(
      h2.getByText('Simple and secure collaboration.'),
    ).toBeVisible();
    await expect(h2.getByText('Flexible export.')).toBeVisible();
    await expect(
      h2.getByText('A new way to organize knowledge.'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('button', { name: process.env.SIGN_IN_EL_TRIGGER })
        .first(),
    ).toBeVisible();

    await expect(footer).toBeVisible();
  });

  test('checks all the elements are visible with dsfr theme', async ({
    page,
  }) => {
    await overrideConfig(page, {
      FRONTEND_THEME: 'dsfr',
      theme_customization: {
        footer: {
          default: {
            externalLinks: [
              {
                label: 'legifrance.gouv.fr',
                href: '#',
              },
            ],
          },
        },
        header: {
          logo: {
            src: '/assets/icon-docs.svg',
            alt: 'Gouvernement Logo',
            style: { width: '110px', height: 'auto' },
          },
          icon: {
            src: '/assets/logo.png',
            style: {
              width: '100px',
              height: 'auto',
            },
            alt: '',
            withTitle: false,
          },
        },
        home: {
          'icon-banner': {
            src: '/assets/icon-docs.svg',
            style: {
              width: '64px',
              height: 'auto',
            },
            alt: '',
          },
        },
      },
    });

    await page.goto('/docs/');

    // Check header content
    const header = page.locator('header').first();
    const footer = page.locator('footer').first();
    await expect(header).toBeVisible({
      timeout: 10000,
    });

    // Check for language picker - it should be visible on desktop
    // Use a more flexible selector that works with both Header and HomeHeader
    const languageButton = page.getByRole('button', {
      name: /Language|Select language/,
    });
    await expect(languageButton).toBeVisible();

    await expect(
      header.getByRole('img', { name: 'Gouvernement Logo' }),
    ).toBeVisible();
    await expect(header.getByTestId('header-icon-docs')).toBeVisible();

    // Check the titles
    const h2 = page.locator('h2');
    await expect(
      h2.getByText('Collaborative writing, Simplified.'),
    ).toBeVisible();
    await expect(
      h2.getByText('An uncompromising writing experience.'),
    ).toBeVisible();
    await expect(
      h2.getByText('Simple and secure collaboration.'),
    ).toBeVisible();
    await expect(h2.getByText('Flexible export.')).toBeVisible();
    await expect(
      h2.getByText('A new way to organize knowledge.'),
    ).toBeVisible();

    await expect(
      page.getByRole('button', { name: 'Start Writing' }),
    ).toBeVisible();

    await expect(footer).toBeVisible();
  });

  test('it checks the homepage feature flag', async ({ page }) => {
    await overrideConfig(page, {
      FRONTEND_HOMEPAGE_FEATURE_ENABLED: false,
    });

    await page.goto('/');

    // Keyclock login page
    await expect(
      page.locator(`${process.env.SIGN_IN_EL_LOGIN_PAGE}`).getByText('impress'),
    ).toBeVisible();
  });

  test('it redirects a direct /home link to login when the homepage feature is disabled', async ({
    page,
  }) => {
    await overrideConfig(page, {
      FRONTEND_HOMEPAGE_FEATURE_ENABLED: false,
    });

    await page.goto('/home/');

    // Keyclock login page
    await expect(
      page.locator(`${process.env.SIGN_IN_EL_LOGIN_PAGE}`).getByText('impress'),
    ).toBeVisible();
  });

  test('it shows the homepage for a direct /home link when the homepage feature is enabled', async ({
    page,
  }) => {
    await overrideConfig(page, {
      FRONTEND_HOMEPAGE_FEATURE_ENABLED: true,
    });

    await page.goto('/home/');

    // Homepage content, not the login page
    await expect(
      page.locator('h2').getByText('An uncompromising writing experience.'),
    ).toBeVisible();
  });
});
