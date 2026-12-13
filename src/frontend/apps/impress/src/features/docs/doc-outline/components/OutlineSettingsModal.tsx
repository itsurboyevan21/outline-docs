import {
  Button,
  Input,
  Modal,
  ModalSize,
  Select,
  TextArea,
  VariantType,
  useToastProvider,
} from '@gouvfr-lasuite/ui-components';
import { ChangeEvent, ClipboardEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, ButtonCloseModal, Text } from '@/components';
import { useUploadFile } from '@/docs/doc-editor/hook';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';

import {
  useDeleteOutline,
  useOutline,
  useSaveOutline,
} from '../api/useOutline';
import {
  LLMProvider,
  useOutlinePullStore,
  useWeaveSettingsStore,
} from '../stores/useOutlineStore';
import { OutlineBlock } from '../types';
import {
  OUTLINE_FILE_ACCEPT,
  OutlineParser,
  parseOutlineFile,
  parseOutlinePaste,
} from '../utils/importOutline';
import { blocksToOutlineItems } from '../utils/outlineItems';
import { DEFAULT_MODELS } from '../utils/weave';

/**
 * Upload, replace or remove the hidden outline, and set the writer's own LLM
 * key for "weave in". The outline itself is never displayed here: once it is
 * in, only counts are shown, so it cannot pull the writer back into it.
 */
export const OutlineSettingsModal = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const { toast } = useToastProvider();
  const { closeSettings } = useOutlinePullStore();
  const { editor } = useEditorStore();
  const { uploadFile } = useUploadFile(docId);
  const { data: outline } = useOutline(docId);
  const { mutateAsync: saveOutline, isPending: isSaving } = useSaveOutline();
  const { mutate: removeOutline } = useDeleteOutline();
  const weaveSettings = useWeaveSettingsStore();

  const [isReplacing, setIsReplacing] = useState(!outline);
  const [pasted, setPasted] = useState<{ text: string; html?: string }>({
    text: '',
  });
  const [isImporting, setIsImporting] = useState(false);
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parser: OutlineParser | undefined = editor
    ? {
        tryParseHTMLToBlocks: (html) => editor.tryParseHTMLToBlocks(html),
        tryParseMarkdownToBlocks: (md) => editor.tryParseMarkdownToBlocks(md),
      }
    : undefined;

  const store = async (blocks: OutlineBlock[], sourceName: string) => {
    const items = blocksToOutlineItems(blocks);
    if (!items.length) {
      toast(
        t('No points found in this outline.', {
          description: 'Toast when an uploaded outline has no usable item',
        }),
        VariantType.ERROR,
      );
      return;
    }
    await saveOutline({ docId, items, sourceName });
    toast(
      t('Outline saved: {{count}} points, now hidden.', {
        count: items.length,
        description: 'Toast after an outline was uploaded',
      }),
      VariantType.SUCCESS,
    );
    setPasted({ text: '' });
    setIsReplacing(false);
  };

  const run = async (task: () => Promise<void>) => {
    setIsImporting(true);
    try {
      await task();
    } catch (error) {
      toast(
        `${t('The outline could not be imported:', {
          description: 'Toast prefix when the outline import fails',
        })} ${error instanceof Error ? error.message : String(error)}`,
        VariantType.ERROR,
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !parser) {
      return;
    }
    void run(async () =>
      store(await parseOutlineFile(file, parser, uploadFile), file.name),
    );
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const html = event.clipboardData.getData('text/html');
    const text = event.clipboardData.getData('text/plain');
    if (html) {
      // Keep the rich version (bullets, tables, images) of what was pasted
      event.preventDefault();
      setPasted({ text, html });
    }
  };

  const handleSavePaste = () => {
    if (!parser || !pasted.text.trim()) {
      return;
    }
    void run(async () =>
      store(
        await parseOutlinePaste(pasted, parser, uploadFile),
        t('Pasted outline', {
          description: 'Name given to an outline pasted as text',
        }),
      ),
    );
  };

  const handleClose = () => {
    closeSettings();
  };

  const busy = isImporting || isSaving;
  const usedCount = outline?.used_item_ids.length ?? 0;
  const counts = outline
    ? outline.items.reduce<Record<string, number>>((acc, item) => {
        acc[item.kind] = (acc[item.kind] || 0) + 1;
        return acc;
      }, {})
    : {};

  return (
    <Modal
      isOpen
      closeOnClickOutside={!busy}
      onClose={handleClose}
      hideCloseButton
      size={ModalSize.MEDIUM}
      aria-labelledby="modal-outline-title"
      title={
        <>
          <Text as="span" $margin="0" id="modal-outline-title" $size="h6">
            {t('Your hidden outline', {
              description: 'Title of the outline settings dialog',
            })}
          </Text>
          <Box $position="absolute" $css="top: 8px; right: 8px;">
            <ButtonCloseModal
              aria-label={t('Close the outline settings', {
                description: 'Accessible name of the close button',
              })}
              onClick={handleClose}
              disabled={busy}
            />
          </Box>
        </>
      }
      rightActions={
        outline && !isReplacing ? (
          <Button fullWidth onClick={handleClose}>
            {t('Back to writing', {
              description: 'Button closing the outline settings',
            })}
          </Button>
        ) : undefined
      }
    >
      <Box $gap="md" $margin={{ bottom: 'md' }}>
        {outline && !isReplacing && (
          <Box $gap="xs">
            <Text as="p" $size="sm" $margin="0">
              {t(
                '{{total}} points are hidden (data: {{data}}, charts: {{charts}}, arguments: {{args}}). {{used}} already pulled into the draft.',
                {
                  total: outline.items.length,
                  data: counts.data || 0,
                  charts: counts.chart || 0,
                  args: counts.argument || 0,
                  used: usedCount,
                  description: 'Summary of the hidden outline',
                },
              )}
            </Text>
            <Text as="p" $size="sm" $margin="0">
              {t(
                'Type +++ while you write to pull in the point that fits your paragraph.',
                { description: 'How to pull from the hidden outline' },
              )}
            </Text>
            <Text as="p" $size="xs" $variation="secondary" $margin="0">
              {outline.source_name}
            </Text>
            <Box $direction="row" $gap="xs">
              <Button
                size="small"
                variant="secondary"
                onClick={() => setIsReplacing(true)}
              >
                {t('Replace outline', {
                  description: 'Button to upload a new outline',
                })}
              </Button>
              <Button
                size="small"
                variant="secondary"
                color="error"
                onClick={() => {
                  if (!isConfirmingRemoval) {
                    setIsConfirmingRemoval(true);
                    return;
                  }
                  removeOutline(docId);
                  setIsConfirmingRemoval(false);
                  setIsReplacing(true);
                }}
              >
                {isConfirmingRemoval
                  ? t('Click again to remove it for good', {
                      description:
                        'Second step of the button deleting the hidden outline',
                    })
                  : t('Remove outline', {
                      description: 'Button deleting the hidden outline',
                    })}
              </Button>
            </Box>
          </Box>
        )}

        {isReplacing && (
          <Box $gap="xs">
            <Text as="p" $size="sm" $margin="0">
              {t(
                'Upload a .docx, .md, .txt or .html file, or paste your outline (from Google Docs or Word too). Data points, charts and arguments become pullable points, then the outline disappears from view.',
                { description: 'Explanation of the outline upload' },
              )}
            </Text>
            <input
              ref={fileRef}
              type="file"
              data-testid="outline-file-input"
              accept={OUTLINE_FILE_ACCEPT}
              onChange={handleFile}
              hidden
            />
            <Box $direction="row" $gap="xs">
              <Button
                size="small"
                disabled={busy || !parser}
                onClick={() => fileRef.current?.click()}
              >
                {t('Choose a file', {
                  description: 'Button opening the file picker',
                })}
              </Button>
              {outline && (
                <Button
                  size="small"
                  variant="tertiary"
                  disabled={busy}
                  onClick={() => setIsReplacing(false)}
                >
                  {t('Cancel', {
                    description:
                      'Button to dismiss a dialog without confirming',
                  })}
                </Button>
              )}
            </Box>
            <TextArea
              label={t('Or paste it here', {
                description: 'Label of the outline paste area',
              })}
              rows={6}
              value={pasted.text}
              disabled={busy}
              onPaste={handlePaste}
              onChange={(event) => setPasted({ text: event.target.value })}
            />
            <Box $direction="row" $gap="xs" $align="center">
              <Button
                size="small"
                disabled={busy || !pasted.text.trim() || !parser}
                onClick={handleSavePaste}
              >
                {busy
                  ? t('Saving…', { description: 'Outline save in progress' })
                  : t('Save and hide', {
                      description: 'Button saving a pasted outline',
                    })}
              </Button>
            </Box>
          </Box>
        )}

        <Box $gap="xs">
          <Text as="h2" $size="sm" $weight="bold" $margin="0">
            {t('Weave in with your own AI (optional)', {
              description: 'Title of the LLM settings',
            })}
          </Text>
          <Text as="p" $size="xs" $variation="secondary" $margin="0">
            {t(
              'Matching is free and runs in your browser. "Weave in" asks an LLM to write the point into your paragraph. Your key is stored in this browser only and sent straight to the provider, who bills you.',
              { description: 'Explanation of the LLM settings' },
            )}
          </Text>
          <Select
            label={t('Provider', { description: 'Label of the LLM provider' })}
            clearable={false}
            options={[
              { label: 'Anthropic (Claude)', value: 'anthropic' },
              { label: 'OpenAI', value: 'openai' },
            ]}
            value={weaveSettings.provider}
            onChange={(event) =>
              weaveSettings.setSettings({
                provider: event.target.value as LLMProvider,
                model: '',
              })
            }
          />
          <Input
            label={t('API key', { description: 'Label of the API key input' })}
            type="password"
            autoComplete="off"
            value={weaveSettings.apiKey}
            onChange={(event) =>
              weaveSettings.setSettings({ apiKey: event.target.value.trim() })
            }
          />
          <Input
            label={t('Model (optional)', {
              description: 'Label of the LLM model input',
            })}
            placeholder={DEFAULT_MODELS[weaveSettings.provider]}
            value={weaveSettings.model}
            onChange={(event) =>
              weaveSettings.setSettings({ model: event.target.value.trim() })
            }
          />
        </Box>
      </Box>
    </Modal>
  );
};
