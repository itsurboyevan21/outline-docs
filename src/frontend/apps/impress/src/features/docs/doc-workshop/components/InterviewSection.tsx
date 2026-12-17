import { Button, TextArea } from '@gouvfr-lasuite/ui-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';
import { Hint, Section, useGuarded } from '@/docs/doc-kit/components/kitUi';
import { askLLM } from '@/docs/doc-kit/utils/llm';
import { useWeaveSettingsStore } from '@/docs/doc-outline/stores/useOutlineStore';
import { useAuth } from '@/features/auth';

import { useCreateWorkshopProposal, useWorkshopProfile } from '../api/workshop';
import { useFeatureTexts } from '../hooks/useFeatureTexts';
import { useSavedWorkshopSettings } from '../hooks/useFeatures';
import {
  InterviewTurn,
  buildInterviewPrompt,
  buildInterviewSystem,
  parseInterviewAnswer,
} from '../utils/interview';

/**
 * The interview: the writer's own model asks how they write, then leaves a
 * "how I write" text and changes to try among the proposals. It runs in the
 * browser on the writer's key, and it can only propose.
 */
export const InterviewSection = () => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const weave = useWeaveSettingsStore();
  const settings = useSavedWorkshopSettings();
  const { authenticated } = useAuth();
  const { data: profile } = useWorkshopProfile(authenticated);
  const { mutateAsync: propose } = useCreateWorkshopProposal();
  const texts = useFeatureTexts();

  const [turns, setTurns] = useState<InterviewTurn[]>([]);
  const [reply, setReply] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [outcome, setOutcome] = useState<number | null>(null);
  const started = turns.length > 0 || isThinking;

  const advance = async (history: InterviewTurn[]) => {
    setIsThinking(true);
    await guarded(async () => {
      const answer = await askLLM({
        provider: weave.provider,
        apiKey: weave.apiKey,
        model: weave.model,
        system: buildInterviewSystem(settings, profile?.about ?? '', texts),
        prompt: buildInterviewPrompt(history),
      });
      const { message, result } = parseInterviewAnswer(answer);
      setTurns(
        message
          ? [...history, { from: 'interviewer', text: message }]
          : history,
      );
      if (!result) {
        return;
      }
      let made = 0;
      if (result.about) {
        await propose({
          summary: t('Your "How I write" text, from the interview', {
            description: 'Summary of the proposal carrying the writing profile',
          }),
          about: result.about,
        });
        made += 1;
      }
      for (const proposal of result.proposals) {
        await propose(proposal);
        made += 1;
      }
      setOutcome(made);
    });
    setIsThinking(false);
  };

  const handleSend = () => {
    const text = reply.trim();
    if (!text) {
      return;
    }
    const history: InterviewTurn[] = [...turns, { from: 'writer', text }];
    setTurns(history);
    setReply('');
    void advance(history);
  };

  const handleStart = () => {
    setTurns([]);
    setOutcome(null);
    void advance([]);
  };

  return (
    <Section
      title={t('Interview', {
        description: 'Title of the interview of the workshop',
      })}
      hint={t(
        'A few questions on how you write, then changes to try. It runs on your own key, or on your own agent: connect it in the Agent tab of the kit and ask it to interview you about how you write.',
        { description: 'Hint of the interview of the workshop' },
      )}
    >
      {turns.map((turn, index) => (
        <Box
          key={index}
          $padding={{ vertical: '3xs', horizontal: 'xs' }}
          $radius="var(--c--globals--spacings--3xs)"
          $background={
            turn.from === 'writer'
              ? 'var(--c--contextuals--background--semantic--neutral--tertiary)'
              : undefined
          }
        >
          <Text $size="xs" $variation="secondary">
            {turn.from === 'writer'
              ? t('You', {
                  description: 'Author of an answer of the interview',
                })
              : t('Interviewer', {
                  description: 'Author of a question of the interview',
                })}
          </Text>
          <Text $size="sm" $css="white-space: pre-wrap;">
            {turn.text}
          </Text>
        </Box>
      ))}
      {isThinking && (
        <Hint>
          {t('Thinking…', {
            description: 'Shown while the model of the interview answers',
          })}
        </Hint>
      )}
      {outcome !== null && (
        <Text $size="sm" $weight="bold" role="status">
          {outcome
            ? t('The interview is over. Proposals waiting below: {{count}}.', {
                description: 'Shown when the interview left proposals',
                count: outcome,
              })
            : t(
                'The interview is over: your setup already fits. Nothing to change.',
                {
                  description: 'Shown when the interview proposed nothing',
                },
              )}
        </Text>
      )}
      {started && outcome === null && turns.length > 0 && (
        <>
          <TextArea
            label={t('Your answer', {
              description: 'Label of the answer field of the interview',
            })}
            rows={2}
            value={reply}
            disabled={isThinking}
            onChange={(event) => setReply(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                handleSend();
              }
            }}
          />
          <Box $direction="row">
            <Button
              size="small"
              disabled={isThinking || !reply.trim()}
              onClick={handleSend}
            >
              {t('Answer', {
                description: 'Button sending an answer of the interview',
              })}
            </Button>
          </Box>
        </>
      )}
      {(!started || outcome !== null) && (
        <Box $direction="row" $align="center" $gap="xs" $wrap="wrap">
          <Button
            size="small"
            variant="secondary"
            disabled={!weave.apiKey}
            onClick={handleStart}
          >
            {outcome === null
              ? t('Start the interview', {
                  description: 'Button starting the interview',
                })
              : t('Start again', {
                  description: 'Button restarting the interview',
                })}
          </Button>
          {!weave.apiKey && (
            <Hint>
              {t('Add your API key in the outline settings first.', {
                description: 'Shown when the interview has no key to run on',
              })}
            </Hint>
          )}
        </Box>
      )}
    </Section>
  );
};
