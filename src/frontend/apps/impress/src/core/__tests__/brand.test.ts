import { describe, expect, it } from 'vitest';

import i18next from '@/i18n/initI18n';

import { PRODUCT_NAME, brandText } from '../brand';

describe('brand', () => {
  it('puts the product name where the former one stood', () => {
    expect(brandText('Docs saves your work automatically', 'Acme')).toBe(
      'Acme saves your work automatically',
    );
    expect(brandText('Home - Docs', 'Acme')).toBe('Home - Acme');
    expect(brandText('Découvrez Docs', 'Acme')).toBe('Découvrez Acme');
  });

  it('leaves other words alone', () => {
    expect(brandText('paste from Google Docs or Word', 'Acme')).toBe(
      'paste from Google Docs or Word',
    );
    expect(brandText('MyCustomDocs and docs', 'Acme')).toBe(
      'MyCustomDocs and docs',
    );
  });

  it('is applied to every translated text', () => {
    expect(i18next.t('Docs')).toBe(PRODUCT_NAME);
    expect(i18next.t('Discover Docs')).toBe(`Discover ${PRODUCT_NAME}`);
  });
});
