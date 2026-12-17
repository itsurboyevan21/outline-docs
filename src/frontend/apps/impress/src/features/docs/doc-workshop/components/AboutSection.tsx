import { Button, TextArea } from '@gouvfr-lasuite/ui-components';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box } from '@/components';
import { Section, useGuarded } from '@/docs/doc-kit/components/kitUi';
import { useAuth } from '@/features/auth';

import { useSaveWorkshopAbout, useWorkshopProfile } from '../api/workshop';

/**
 * "How I write": the half page the interview drafts. It is the writer's to
 * edit, and what later proposals are judged against.
 */
export const AboutSection = () => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { authenticated } = useAuth();
  const { data: profile } = useWorkshopProfile(authenticated);
  const { mutateAsync: saveAbout, isPending } = useSaveWorkshopAbout();
  const saved = profile?.about ?? '';
  const [about, setAbout] = useState(saved);

  useEffect(() => {
    setAbout(saved);
  }, [saved]);

  return (
    <Section
      title={t('How I write', {
        description: 'Title of the writing profile of the workshop',
      })}
      hint={t(
        'A short description of how you work. The interview drafts it, you correct it, and your agent reads it before proposing anything.',
        { description: 'Hint of the writing profile of the workshop' },
      )}
    >
      <TextArea
        label={t('How I write', {
          description: 'Label of the writing profile field',
        })}
        rows={5}
        maxLength={20000}
        value={about}
        onChange={(event) => setAbout(event.target.value)}
      />
      <Box $direction="row">
        <Button
          size="small"
          variant="secondary"
          disabled={isPending || about === saved}
          onClick={() =>
            void guarded(
              () => saveAbout(about),
              t('Saved.', {
                description: 'Toast after saving the writing profile',
              }),
            )
          }
        >
          {t('Save', { description: 'Button saving the writing profile' })}
        </Button>
      </Box>
    </Section>
  );
};
