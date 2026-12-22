/**
 * The name of the product, in one place.
 *
 * The interface was written with the name "Docs" inside its sentences, in
 * every language. Rather than rewrite each of them, the name is swapped when
 * a text is displayed (see `i18n/initI18n.ts`). To rename the product, change
 * the default below, or set `NEXT_PUBLIC_PRODUCT_NAME` at build time.
 */
export const PRODUCT_NAME =
  process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Counterweight';

/** "Docs" as a word of its own, but not the "Docs" of "Google Docs". */
const FORMER_NAME = /(?<!Google )\bDocs\b/g;

export const brandText = (text: string, name = PRODUCT_NAME): string =>
  text.replace(FORMER_NAME, name);
