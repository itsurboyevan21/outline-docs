import { Button } from '@gouvfr-lasuite/ui-components';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';
import {
  Hint,
  Row,
  Section,
  useGuarded,
} from '@/docs/doc-kit/components/kitUi';
import { useAuth } from '@/features/auth';

import {
  useAnswerWorkshopProposal,
  useWorkshopProposals,
} from '../api/workshop';
import { useFeatureTexts } from '../hooks/useFeatureTexts';
import { FeatureId } from '../packages';
import { useWorkshopSessionStore } from '../stores/useWorkshopStore';
import { ProposedSwitch, RecipeChange } from '../types';
import { recipeNeeds } from '../utils/recipes';

/**
 * What the writer's agent or the interview suggests. Nothing here has
 * changed anything yet: each proposal can be tried in this tab, kept or
 * dropped.
 */
export const ProposalsSection = ({ locked }: { locked: boolean }) => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { authenticated } = useAuth();
  const { data: proposals } = useWorkshopProposals(authenticated, true);
  const { mutateAsync: answer } = useAnswerWorkshopProposal();
  const startTrial = useWorkshopSessionStore((state) => state.startTrial);
  const texts = useFeatureTexts();

  if (!proposals?.length) {
    return null;
  }

  const describe = ({ feature, on }: ProposedSwitch) => {
    const name = feature
      ? (texts[feature as FeatureId]?.[0] ?? feature)
      : t('every tool of the package', {
          description: 'Name of a whole package in a proposed switch',
        });
    return on
      ? t('{{name}} on', { description: 'A proposed switch turned on', name })
      : t('{{name}} off', {
          description: 'A proposed switch turned off',
          name,
        });
  };

  const describeRecipe = (change: RecipeChange) => {
    if (change.action === 'remove') {
      return t('Removes the command /{{id}}', {
        description: 'A proposal removing a recipe',
        id: change.id,
      });
    }
    const needs = recipeNeeds(change.recipe);
    const reads = [
      needs.paragraph &&
        t('reads the paragraph at the cursor', {
          description: 'What a proposed recipe reaches: the paragraph',
        }),
      needs.shelf &&
        t('reads the shelf of the post', {
          description: 'What a proposed recipe reaches: the shelf',
        }),
      needs.model
        ? t('asks your own model', {
            description: 'What a proposed recipe reaches: the model',
          })
        : t('inserts a fixed text', {
            description: 'What a proposed recipe does: a template',
          }),
    ].filter(Boolean);
    return t('New command “{{name}}”: {{reads}}', {
      description: 'A proposal adding a recipe, and what it reaches',
      name: change.recipe.name,
      reads: reads.join(', '),
    });
  };

  return (
    <Section
      title={t('Proposals', {
        description: 'Title of the proposals of the workshop',
      })}
      hint={t(
        'Suggested by your agent or the interview. Nothing changes until you keep one. Try turns it on in this tab only.',
        { description: 'Hint of the proposals of the workshop' },
      )}
    >
      {proposals.map((proposal) => (
        <Row key={proposal.id}>
          <Box $flex="1" $gap="3xs">
            <Text $size="sm" $weight="bold">
              {proposal.summary}
            </Text>
            {proposal.reason && <Hint>{proposal.reason}</Hint>}
            {proposal.switches.length > 0 && (
              <Hint>{proposal.switches.map(describe).join(' · ')}</Hint>
            )}
            {(proposal.recipes ?? []).map((change, index) => (
              <Hint key={index}>{describeRecipe(change)}</Hint>
            ))}
            {proposal.about !== null && (
              <Hint>
                {t('Replaces your "How I write" text with: {{about}}', {
                  description: 'What a proposal does to the writing profile',
                  about:
                    proposal.about.length > 280
                      ? `${proposal.about.slice(0, 280)}…`
                      : proposal.about,
                })}
              </Hint>
            )}
          </Box>
          {(proposal.switches.length > 0 ||
            (proposal.recipes ?? []).length > 0) && (
            <Button
              size="small"
              variant="secondary"
              disabled={locked}
              aria-label={t('Try: {{summary}}', {
                description: 'Accessible name of the try button of a proposal',
                summary: proposal.summary,
              })}
              onClick={() =>
                startTrial({
                  settings: proposal.settings,
                  summary: proposal.summary,
                  proposalId: proposal.id,
                })
              }
            >
              {t('Try', { description: 'Button trying a proposal' })}
            </Button>
          )}
          <Button
            size="small"
            disabled={locked}
            aria-label={t('Keep: {{summary}}', {
              description: 'Accessible name of the keep button of a proposal',
              summary: proposal.summary,
            })}
            onClick={() =>
              void guarded(() => answer({ id: proposal.id, action: 'keep' }))
            }
          >
            {t('Keep', { description: 'Button keeping the change tried' })}
          </Button>
          <Button
            size="small"
            variant="tertiary"
            color="neutral"
            disabled={locked}
            aria-label={t('Drop: {{summary}}', {
              description: 'Accessible name of the drop button of a proposal',
              summary: proposal.summary,
            })}
            onClick={() =>
              void guarded(() => answer({ id: proposal.id, action: 'drop' }))
            }
          >
            {t('Drop', { description: 'Button dropping the change tried' })}
          </Button>
        </Row>
      ))}
    </Section>
  );
};
