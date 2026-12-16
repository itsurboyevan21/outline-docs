import { Button, Input, Select, TextArea } from '@gouvfr-lasuite/ui-components';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box } from '@/components';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';
import { insertBlocksAtCursor } from '@/docs/doc-outline/utils/editorBridge';

import {
  activePack,
  useDeleteStylePack,
  useLogos,
  useSaveLogo,
  useSaveStylePack,
  useStylePacks,
} from '../api/kit';
import { useKitStore } from '../stores/useKitStore';
import { StylePackFile } from '../types';

import { Hint, Section, download, useGuarded } from './kitUi';

/** Read a skill from a SKILL.md, or from the .zip / .skill folder holding it. */
const readSkillFile = async (file: File): Promise<string> => {
  if (!/\.(zip|skill)$/i.test(file.name)) {
    return file.text();
  }
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const entry = Object.values(zip.files)
    .filter((candidate) => /(^|\/)SKILL\.md$/i.test(candidate.name))
    .sort((a, b) => a.name.length - b.name.length)[0];
  if (!entry) {
    throw new Error('No SKILL.md in this file.');
  }
  return entry.async('string');
};

/**
 * A style pack is how a writer's posts look and read: their own chart skill,
 * handed as is to whatever draws their charts, and the skeleton of a post.
 * With the logo bank it exports as one file, to carry to another account.
 */
export const StyleTab = () => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { editor } = useEditorStore();
  const close = useKitStore((state) => state.close);
  const { data: packs } = useStylePacks();
  const { data: logos } = useLogos();
  const { mutateAsync: save, isPending } = useSaveStylePack();
  const { mutateAsync: remove } = useDeleteStylePack();
  const { mutateAsync: saveLogo } = useSaveLogo();
  const skillRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const current = activePack(packs);
  const [name, setName] = useState('');
  const [skill, setSkill] = useState('');
  const [template, setTemplate] = useState('');

  const currentId = current?.id;
  useEffect(() => {
    setName(current?.name ?? '');
    setSkill(current?.skill ?? '');
    setTemplate(current?.post_template ?? '');
    // Reload the form when another pack becomes the active one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const handleSave = () =>
    guarded(
      () =>
        save({
          id: current?.id,
          name: name.trim() || 'My style',
          skill,
          post_template: template,
          is_active: true,
        }),
      t('Style pack saved.', {
        description: 'Toast after saving a style pack',
      }),
    );

  const handleSkillFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void guarded(async () => setSkill(await readSkillFile(file)));
    }
  };

  const handleExport = () => {
    const pack: StylePackFile = {
      format: 'docs-style-pack',
      version: 1,
      name: name.trim() || 'My style',
      skill,
      post_template: template,
      logos: (logos ?? []).map(({ name: logoName, aliases, light, dark }) => ({
        name: logoName,
        aliases,
        light,
        dark,
      })),
    };
    download(
      `${pack.name.replace(/[^\w-]+/g, '-').toLowerCase()}.stylepack.json`,
      new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }),
    );
  };

  const handleImport = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    void guarded(
      async () => {
        const pack = JSON.parse(await file.text()) as Partial<StylePackFile>;
        if (
          pack.format !== 'docs-style-pack' ||
          typeof pack.name !== 'string'
        ) {
          throw new Error('This is not a style pack file.');
        }
        await save({
          name: pack.name.slice(0, 100),
          skill: String(pack.skill ?? ''),
          post_template: String(pack.post_template ?? ''),
          is_active: true,
        });
        const known = new Set(
          (logos ?? []).map((logo) => logo.name.toLowerCase()),
        );
        for (const logo of Array.isArray(pack.logos) ? pack.logos : []) {
          if (logo?.name && !known.has(String(logo.name).toLowerCase())) {
            await saveLogo({
              name: String(logo.name),
              aliases: Array.isArray(logo.aliases) ? logo.aliases : [],
              light: String(logo.light ?? ''),
              dark: String(logo.dark ?? ''),
            });
          }
        }
      },
      t('Style pack imported.', {
        description: 'Toast after importing a style pack',
      }),
    );
  };

  const handleUseTemplate = () => {
    if (!editor || !template.trim()) {
      return;
    }
    insertBlocksAtCursor(editor, editor.tryParseMarkdownToBlocks(template));
    close();
  };

  return (
    <Box $gap="md">
      {packs && packs.length > 1 && (
        <Select
          label={t('Active style pack', {
            description: 'Label of the style pack selector',
          })}
          clearable={false}
          options={packs.map((pack) => ({ label: pack.name, value: pack.id }))}
          value={current?.id}
          onChange={(event) =>
            void guarded(() =>
              save({ id: String(event.target.value), is_active: true }),
            )
          }
        />
      )}
      <Section
        title={t('Chart skill', { description: 'Title of the chart skill' })}
        hint={t(
          'Paste the SKILL.md of your own chart skill, or load its file. It goes as is to your chart maker with every chart request and decides the whole look. The editor has no chart styling of its own.',
          { description: 'Explanation of the chart skill' },
        )}
      >
        <Input
          label={t('Pack name', {
            description: 'Label of the style pack name',
          })}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          ref={skillRef}
          type="file"
          hidden
          data-testid="skill-file-input"
          accept=".md,.txt,.zip,.skill"
          onChange={handleSkillFile}
        />
        <Box $direction="row">
          <Button
            size="small"
            variant="secondary"
            onClick={() => skillRef.current?.click()}
          >
            {t('Load a skill file (.md, .zip, .skill)', {
              description: 'Button loading a chart skill from a file',
            })}
          </Button>
        </Box>
        <TextArea
          label={t('Skill (SKILL.md)', {
            description: 'Label of the chart skill text',
          })}
          rows={10}
          value={skill}
          onChange={(event) => setSkill(event.target.value)}
        />
      </Section>

      <Section
        title={t('Post template', {
          description: 'Title of the post template',
        })}
        hint={t(
          'The skeleton of a post, in Markdown: headings, standing sections, a [paywall] line where the paywall goes.',
          { description: 'Explanation of the post template' },
        )}
      >
        <TextArea
          label={t('Template (Markdown)', {
            description: 'Label of the post template text',
          })}
          rows={6}
          value={template}
          onChange={(event) => setTemplate(event.target.value)}
        />
        <Box $direction="row">
          <Button
            size="small"
            variant="secondary"
            disabled={!editor || !template.trim()}
            onClick={handleUseTemplate}
          >
            {t('Insert the template in this post', {
              description: 'Button inserting the post template in the draft',
            })}
          </Button>
        </Box>
      </Section>

      <Box $direction="row" $gap="xs" $wrap="wrap">
        <Button
          size="small"
          disabled={isPending}
          onClick={() => void handleSave()}
        >
          {t('Save style pack', {
            description: 'Button saving the style pack',
          })}
        </Button>
        <Button size="small" variant="secondary" onClick={handleExport}>
          {t('Export pack (with logos)', {
            description: 'Button exporting the style pack to a file',
          })}
        </Button>
        <input
          ref={importRef}
          type="file"
          hidden
          data-testid="pack-file-input"
          accept=".json,application/json"
          onChange={handleImport}
        />
        <Button
          size="small"
          variant="secondary"
          onClick={() => importRef.current?.click()}
        >
          {t('Import a pack', {
            description: 'Button importing a style pack from a file',
          })}
        </Button>
        {current && (
          <Button
            size="small"
            variant="tertiary"
            color="error"
            onClick={() => void guarded(() => remove(current.id))}
          >
            {t('Delete this pack', {
              description: 'Button deleting the active style pack',
            })}
          </Button>
        )}
      </Box>
      <Hint>
        {t('Importing a pack never replaces a logo you already have.', {
          description: 'Note about importing a style pack',
        })}
      </Hint>
    </Box>
  );
};
