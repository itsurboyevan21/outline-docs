import { Button, Input } from '@gouvfr-lasuite/ui-components';
import { ChangeEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';

import { useDeleteLogo, useLogos, useSaveLogo } from '../api/kit';

import { Hint, Row, Section, fileToDataUrl, useGuarded } from './kitUi';

const LOGO_ACCEPT =
  '.png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml';
const MAX_LOGO_BYTES = 400 * 1024;

const nameFromFile = (file: File) =>
  file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b(logo|dark|light)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The logo bank: logos by company name, with aliases and an optional version
 * for dark backgrounds. Chart makers look them up by name, and are told when
 * one is missing rather than left to invent it.
 */
export const LogosTab = () => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { data: logos } = useLogos();
  const { mutateAsync: save, isPending } = useSaveLogo();
  const { mutateAsync: remove } = useDeleteLogo();
  const bulkRef = useRef<HTMLInputElement>(null);
  const darkRef = useRef<HTMLInputElement>(null);
  const [darkFor, setDarkFor] = useState('');
  const [aliases, setAliases] = useState<Record<string, string>>({});

  const read = async (file: File) => {
    if (file.size > MAX_LOGO_BYTES) {
      throw new Error(`${file.name}: larger than 400 KB`);
    }
    return fileToDataUrl(file);
  };

  const handleBulk = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void guarded(async () => {
      for (const file of files) {
        await save({
          name: nameFromFile(file) || file.name,
          light: await read(file),
        });
      }
    });
  };

  const handleDark = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file && darkFor) {
      void guarded(async () => save({ id: darkFor, dark: await read(file) }));
    }
  };

  return (
    <Box $gap="md">
      <Section
        title={t('Logo bank', { description: 'Title of the logo bank' })}
        hint={t(
          'Your chart maker finds logos here by name. A logo that is not in the bank is left out and reported, never invented. File names become logo names.',
          { description: 'Explanation of the logo bank' },
        )}
      >
        <input
          ref={bulkRef}
          type="file"
          multiple
          hidden
          data-testid="logo-file-input"
          accept={LOGO_ACCEPT}
          onChange={handleBulk}
        />
        <input
          ref={darkRef}
          type="file"
          hidden
          accept={LOGO_ACCEPT}
          onChange={handleDark}
        />
        <Box $direction="row">
          <Button
            size="small"
            disabled={isPending}
            onClick={() => bulkRef.current?.click()}
          >
            {t('Add logos', { description: 'Button adding logos to the bank' })}
          </Button>
        </Box>
        {!logos?.length && (
          <Hint>
            {t('No logo yet.', { description: 'Empty state of the logo bank' })}
          </Hint>
        )}
        {logos?.map((logo) => (
          <Row key={logo.id}>
            <img
              src={logo.light || logo.dark}
              alt=""
              style={{ width: 44, height: 32, objectFit: 'contain' }}
            />
            {logo.dark && (
              <img
                src={logo.dark}
                alt=""
                style={{
                  width: 44,
                  height: 32,
                  objectFit: 'contain',
                  background: '#15161b',
                }}
              />
            )}
            <Box $flex="1" $css="min-width: 0;" $gap="3xs">
              <Text $size="sm" $weight="bold">
                {logo.name}
              </Text>
              <Input
                label={t('Also known as (comma separated)', {
                  description: 'Label of the aliases of a logo',
                })}
                value={aliases[logo.id] ?? logo.aliases.join(', ')}
                onChange={(event) =>
                  setAliases({ ...aliases, [logo.id]: event.target.value })
                }
                onBlur={() => {
                  const next = (aliases[logo.id] ?? logo.aliases.join(', '))
                    .split(',')
                    .map((alias) => alias.trim())
                    .filter(Boolean);
                  if (next.join('|') !== logo.aliases.join('|')) {
                    void guarded(() => save({ id: logo.id, aliases: next }));
                  }
                }}
              />
            </Box>
            <Button
              size="nano"
              variant="tertiary"
              onClick={() => {
                setDarkFor(logo.id);
                darkRef.current?.click();
              }}
            >
              {t('Dark version', {
                description:
                  'Button adding the version of a logo for dark backgrounds',
              })}
            </Button>
            <Button
              size="nano"
              variant="tertiary"
              color="error"
              aria-label={t('Remove {{name}}', {
                name: logo.name,
                description: 'Accessible name of the button removing a source',
              })}
              onClick={() => void guarded(() => remove(logo.id))}
            >
              {t('Remove', { description: 'Button removing an item' })}
            </Button>
          </Row>
        ))}
      </Section>
    </Box>
  );
};
