import { Button, Input } from '@gouvfr-lasuite/ui-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { baseApiUrl } from '@/api';
import { Box, Text } from '@/components';

import {
  useAgentTokens,
  useCreateAgentToken,
  useDeleteAgentToken,
} from '../api/kit';

import { Hint, Row, Section, useGuarded } from './kitUi';

const Code = ({ children }: { children: string }) => (
  <Text
    as="pre"
    $size="xs"
    $margin="0"
    $padding="xs"
    $radius="var(--c--globals--spacings--3xs)"
    $css="white-space: pre-wrap; word-break: break-all; background: var(--c--contextuals--background--semantic--neutral--tertiary); font-family: monospace;"
  >
    {children}
  </Text>
);

/**
 * Agent access: the writer's own agent (Claude or another MCP client)
 * connects to their shelf, logo bank, chart skill, outlines and chart
 * requests, and works with the skills it already has.
 */
export const AgentTab = () => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { data: tokens } = useAgentTokens();
  const { mutateAsync: create, isPending } = useCreateAgentToken();
  const { mutateAsync: revoke } = useDeleteAgentToken();
  const [name, setName] = useState('');
  const [key, setKey] = useState('');

  const url = `${new URL(baseApiUrl(), window.location.origin).toString()}mcp/`;
  const shownKey = key || '<token>';

  return (
    <Box $gap="md">
      <Section
        title={t('Connect your own agent', {
          description: 'Title of the agent access settings',
        })}
        hint={t(
          'Your agent reads your shelf, logo bank, chart skill and outlines, sees the charts you ask for with the hotkey, and sends its drawings back. It runs on your own plan: this site never pays for it. The editor cannot wake your agent, so ask it to check for chart requests.',
          { description: 'Explanation of the agent access' },
        )}
      >
        <Box $direction="row" $gap="xs" $align="flex-end">
          <Box $flex="1">
            <Input
              label={t('Name of the token (e.g. Claude)', {
                description: 'Label of the name of an agent token',
              })}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Box>
          <Button
            size="small"
            disabled={isPending || !name.trim()}
            onClick={() =>
              void guarded(async () => {
                const token = await create(name.trim());
                setKey(token.key ?? '');
                setName('');
              })
            }
          >
            {t('Create a token', {
              description: 'Button creating an agent token',
            })}
          </Button>
        </Box>
        {key && (
          <>
            <Text as="p" $size="sm" $weight="bold" $margin="0">
              {t('Copy this token now. It is not shown again.', {
                description: 'Warning shown once with a new agent token',
              })}
            </Text>
            <Code>{key}</Code>
            <Box $direction="row">
              <Button
                size="nano"
                variant="secondary"
                onClick={() => void navigator.clipboard.writeText(key)}
              >
                {t('Copy token', { description: 'Button copying the token' })}
              </Button>
            </Box>
          </>
        )}
      </Section>

      <Section
        title={t('How to connect', {
          description: 'Title of the agent connection instructions',
        })}
      >
        <Hint>
          {t('Claude Code, in a terminal:', {
            description: 'Lead-in of the Claude Code connection command',
          })}
        </Hint>
        <Code>{`claude mcp add --transport http writing-kit ${url} --header "Authorization: Bearer ${shownKey}"`}</Code>
        <Hint>
          {t(
            'Apps that only take a connector URL (the token is part of it, keep it private):',
            { description: 'Lead-in of the connector URL holding the token' },
          )}
        </Hint>
        <Code>{`${url}${shownKey}/`}</Code>
        <Hint>
          {t(
            'Then set "Chart maker" to "My agent" in the Charts tab, and tell your agent: "check my chart requests and draw them with my chart skill".',
            { description: 'Last step of the agent connection instructions' },
          )}
        </Hint>
      </Section>

      <Section
        title={t('Tokens', {
          description: 'Title of the list of agent tokens',
        })}
      >
        {!tokens?.length && (
          <Hint>
            {t('No token yet.', {
              description: 'Empty state of the agent tokens',
            })}
          </Hint>
        )}
        {tokens?.map((token) => (
          <Row key={token.id}>
            <Box $flex="1">
              <Text $size="sm" $weight="bold">
                {token.name}
              </Text>
              <Text $size="xs" $variation="secondary">
                {`${token.prefix}… · ${
                  token.last_used_at
                    ? new Date(token.last_used_at).toLocaleString()
                    : t('never used', {
                        description: 'An agent token that was never used',
                      })
                }`}
              </Text>
            </Box>
            <Button
              size="nano"
              variant="tertiary"
              color="error"
              onClick={() => void guarded(() => revoke(token.id))}
            >
              {t('Revoke', { description: 'Button revoking an agent token' })}
            </Button>
          </Row>
        ))}
      </Section>
    </Box>
  );
};
