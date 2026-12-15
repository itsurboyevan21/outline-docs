import { Button, Input, TextArea } from '@gouvfr-lasuite/ui-components';
import { ChangeEvent, ClipboardEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';
import { useOutline, useSaveOutline } from '@/docs/doc-outline/api/useOutline';
import { useWeaveSettingsStore } from '@/docs/doc-outline/stores/useOutlineStore';
import { docxToHtml } from '@/docs/doc-outline/utils/docx';
import { blocksToOutlineItems } from '@/docs/doc-outline/utils/outlineItems';

import {
  useCreateSource,
  useDeleteSource,
  useShelf,
  useUpdateSource,
} from '../api/kit';
import { ShelfSourceInput } from '../types';
import { askLLM } from '../utils/llm';
import {
  RESEARCH_OUTLINE_SYSTEM,
  buildResearchPrompt,
} from '../utils/researchOutline';
import {
  DATASET_FILE_ACCEPT,
  Table,
  describeTable,
  parseDatasetFile,
  parseDelimited,
  parseHtmlTable,
  parseTableText,
} from '../utils/tabular';

import { Hint, Row, Section, useGuarded } from './kitUi';

const DOCUMENT_ACCEPT = '.md,.markdown,.html,.htm,.docx';
const TABLE_FILE = /\.(csv|tsv|xlsx)$/i;

const htmlToText = (html: string) =>
  new DOMParser()
    .parseFromString(html, 'text/html')
    .body.textContent?.replace(/\n{3,}/g, '\n\n')
    .trim() ?? '';

const baseName = (name: string) => name.replace(/\.[^.]+$/, '');

/** Pasted text is a table when every line splits into the same columns. */
const looksTabular = (text: string) => {
  const grid = parseDelimited(text);
  return (
    grid.length >= 2 &&
    grid[0].length >= 2 &&
    grid.every((row) => row.length === grid[0].length)
  );
};

/**
 * The research shelf: datasets and research documents, for this post or kept
 * in the permanent library. They stay out of sight while drafting: `+++` and
 * the chart hotkey reach into them.
 */
export const ShelfTab = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { editor } = useEditorStore();
  const { data: sources } = useShelf(docId);
  const { data: outline } = useOutline(docId);
  const { mutateAsync: create, isPending: isCreating } = useCreateSource();
  const { mutateAsync: update } = useUpdateSource();
  const { mutateAsync: remove } = useDeleteSource();
  const { mutateAsync: saveOutline } = useSaveOutline();
  const weave = useWeaveSettingsStore();

  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [citation, setCitation] = useState('');
  const [inLibrary, setInLibrary] = useState(false);
  const [pasted, setPasted] = useState<{ text: string; html?: string }>({
    text: '',
  });
  const [angle, setAngle] = useState('');
  const [draft, setDraft] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);

  const add = (
    source: Pick<ShelfSourceInput, 'kind' | 'name'> &
      Partial<Table> & { text?: string },
  ) =>
    create({
      document: inLibrary ? null : docId,
      kind: source.kind,
      name: (name.trim() || source.name).slice(0, 255),
      source: citation.trim().slice(0, 1000),
      description:
        source.kind === 'dataset'
          ? describeTable({
              columns: source.columns ?? [],
              rows: source.rows ?? [],
            })
          : `${(source.text ?? '').split(/\s+/).filter(Boolean).length} words`,
      columns: source.columns ?? [],
      rows: source.rows ?? [],
      text: source.text ?? '',
    });

  const addFile = async (file: File) => {
    if (TABLE_FILE.test(file.name)) {
      const table = await parseDatasetFile(file);
      if (!table.rows.length) {
        throw new Error(`${file.name}: no rows found`);
      }
      return add({ kind: 'dataset', name: baseName(file.name), ...table });
    }
    const lower = file.name.toLowerCase();
    const text = lower.endsWith('.docx')
      ? htmlToText(await docxToHtml(file))
      : /\.html?$/.test(lower)
        ? htmlToText(await file.text())
        : await file.text();
    // A .txt file may hold a table as well as prose
    if (lower.endsWith('.txt') && looksTabular(text)) {
      return add({
        kind: 'dataset',
        name: baseName(file.name),
        ...parseTableText(text),
      });
    }
    return add({ kind: 'document', name: baseName(file.name), text });
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void guarded(async () => {
      for (const file of files) {
        await addFile(file);
      }
      setName('');
    });
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const html = event.clipboardData.getData('text/html');
    if (html && parseHtmlTable(html)) {
      // Keep the table a spreadsheet or a web page put on the clipboard
      event.preventDefault();
      setPasted({ text: event.clipboardData.getData('text/plain'), html });
    }
  };

  const handleAddPasted = () =>
    guarded(async () => {
      const fallback = t('Pasted source', {
        description: 'Default name of a source pasted on the research shelf',
      });
      const table =
        (pasted.html && parseHtmlTable(pasted.html)) ||
        (looksTabular(pasted.text) ? parseTableText(pasted.text) : null);
      await (table
        ? add({ kind: 'dataset', name: fallback, ...table })
        : add({ kind: 'document', name: fallback, text: pasted.text }));
      setPasted({ text: '' });
      setName('');
    });

  const handleDraftOutline = async () => {
    setIsDrafting(true);
    await guarded(async () => {
      setDraft(
        await askLLM({
          provider: weave.provider,
          apiKey: weave.apiKey,
          model: weave.model,
          system: RESEARCH_OUTLINE_SYSTEM,
          prompt: buildResearchPrompt(sources ?? [], angle),
        }),
      );
    });
    setIsDrafting(false);
  };

  const handleSaveOutline = () =>
    guarded(
      async () => {
        if (!editor) {
          throw new Error('The editor is not ready.');
        }
        const items = blocksToOutlineItems(
          editor.tryParseMarkdownToBlocks(draft),
        );
        if (!items.length) {
          throw new Error('No points found in this outline.');
        }
        await saveOutline({
          docId,
          items,
          sourceName: t('Drafted from the research shelf', {
            description: 'Name of an outline written by the LLM from the shelf',
          }),
        });
        setDraft('');
      },
      t('Outline saved, now hidden.', {
        description: 'Toast after saving an outline drafted from the shelf',
      }),
    );

  return (
    <Box $gap="md">
      <Section
        title={t('On the shelf', {
          description: 'Title of the list of research sources',
        })}
        hint={t(
          'Hidden while you write. Type +++ to pull a figure, press Ctrl/⌘+Shift+G to chart the paragraph you are on.',
          { description: 'How the research shelf is used while drafting' },
        )}
      >
        {!sources?.length && (
          <Hint>
            {t('Nothing yet. Add a dataset or a research document below.', {
              description: 'Empty state of the research shelf',
            })}
          </Hint>
        )}
        {sources?.map((source) => (
          <Row key={source.id}>
            <Box $flex="1" $css="min-width: 0;">
              <Text $size="sm" $weight="bold">
                {source.name}
              </Text>
              <Text $size="xs" $variation="secondary">
                {[
                  source.document
                    ? t('This post', {
                        description: 'Tag of a source kept for one post only',
                      })
                    : t('Library', {
                        description:
                          'Tag of a source kept in the permanent library',
                      }),
                  source.description,
                  source.source,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Box>
            <Button
              size="nano"
              variant="tertiary"
              onClick={() =>
                void guarded(() =>
                  update({
                    id: source.id,
                    document: source.document ? null : docId,
                  }),
                )
              }
            >
              {source.document
                ? t('Keep in library', {
                    description:
                      'Button moving a source to the permanent library',
                  })
                : t('This post only', {
                    description: 'Button tying a library source to this post',
                  })}
            </Button>
            <Button
              size="nano"
              variant="tertiary"
              color="error"
              aria-label={t('Remove {{name}}', {
                name: source.name,
                description: 'Accessible name of the button removing a source',
              })}
              onClick={() => void guarded(() => remove(source.id))}
            >
              {t('Remove', { description: 'Button removing an item' })}
            </Button>
          </Row>
        ))}
      </Section>

      <Section
        title={t('Add a source', {
          description: 'Title of the form adding a research source',
        })}
        hint={t(
          'Datasets: .csv, .tsv, .xlsx or a pasted table. Research documents: .md, .txt, .docx, .html or pasted text.',
          { description: 'Formats accepted on the research shelf' },
        )}
      >
        <Input
          label={t('Name (optional)', {
            description: 'Label of the name of a research source',
          })}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          label={t('Cite as (optional)', {
            description: 'Label of the citation of a research source',
          })}
          value={citation}
          onChange={(event) => setCitation(event.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={inLibrary}
            onChange={(event) => setInLibrary(event.target.checked)}
          />{' '}
          <Text as="span" $size="sm">
            {t('Keep in my permanent library, for every post', {
              description: 'Checkbox storing a source in the permanent library',
            })}
          </Text>
        </label>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          data-testid="shelf-file-input"
          accept={`${DATASET_FILE_ACCEPT},${DOCUMENT_ACCEPT}`}
          onChange={handleFiles}
        />
        <Box $direction="row" $gap="xs">
          <Button
            size="small"
            disabled={isCreating}
            onClick={() => fileRef.current?.click()}
          >
            {t('Choose files', {
              description: 'Button opening the file picker for several files',
            })}
          </Button>
        </Box>
        <TextArea
          label={t('Or paste a table or text here', {
            description: 'Label of the paste area of the research shelf',
          })}
          rows={4}
          value={pasted.text}
          onPaste={handlePaste}
          onChange={(event) => setPasted({ text: event.target.value })}
        />
        <Box $direction="row">
          <Button
            size="small"
            disabled={isCreating || !pasted.text.trim()}
            onClick={() => void handleAddPasted()}
          >
            {t('Add to the shelf', {
              description: 'Button adding pasted content to the research shelf',
            })}
          </Button>
        </Box>
      </Section>

      <Section
        title={t('Draft an outline from this shelf (optional)', {
          description: 'Title of the research to outline tool',
        })}
        hint={t(
          'Your own AI key reads the shelf and proposes a first outline. You edit it, then it is hidden like any outline.',
          { description: 'Explanation of the research to outline tool' },
        )}
      >
        <Input
          label={t('Angle of the post (optional)', {
            description: 'Label of the angle given to the outline drafter',
          })}
          value={angle}
          onChange={(event) => setAngle(event.target.value)}
        />
        <Box $direction="row">
          <Button
            size="small"
            variant="secondary"
            disabled={isDrafting || !sources?.length || !weave.apiKey}
            onClick={() => void handleDraftOutline()}
          >
            {isDrafting
              ? t('Reading your research…', {
                  description: 'Button while the outline is being drafted',
                })
              : t('Draft an outline', {
                  description: 'Button drafting an outline from the shelf',
                })}
          </Button>
        </Box>
        {!weave.apiKey && (
          <Hint>
            {t('Add your API key in the outline settings to use this.', {
              description: 'Hint when an LLM feature has no API key',
            })}
          </Hint>
        )}
        {draft && (
          <>
            <TextArea
              label={t('Outline draft', {
                description: 'Label of the drafted outline, editable',
              })}
              rows={12}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Box $direction="row" $gap="xs" $align="center">
              <Button size="small" onClick={() => void handleSaveOutline()}>
                {outline
                  ? t('Replace my outline and hide', {
                      description:
                        'Button saving a drafted outline over the current one',
                    })
                  : t('Save and hide', {
                      description: 'Button saving a pasted outline',
                    })}
              </Button>
            </Box>
          </>
        )}
      </Section>
    </Box>
  );
};
