import { Button } from '@gouvfr-lasuite/ui-components';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box } from '@/components';
import { useEditorStore } from '@/docs/doc-editor/stores/useEditorStore';

import {
  PAYWALL_MARKER,
  SubstackExport,
  embedImages,
  fetchImageForSubstack,
  toSubstackHtml,
} from '../utils/substack';

import { Hint, Section, download, useGuarded } from './kitUi';

/**
 * Hand the finished draft over to Substack. Substack has no way to receive a
 * post from another tool, so the handoff is a clean copy and paste, with the
 * charts sized for it.
 */
export const PublishTab = ({ title }: { title: string }) => {
  const { t } = useTranslation();
  const guarded = useGuarded();
  const { editor } = useEditorStore();
  const [busy, setBusy] = useState(false);

  // The editor renders its blocks to HTML with React: that cannot happen
  // while this component itself renders, so the export is read afterwards
  const read = useCallback(
    () =>
      editor ? toSubstackHtml(editor.blocksToHTMLLossy(editor.document)) : null,
    [editor],
  );
  const [summary, setSummary] = useState<SubstackExport | null>(null);
  useEffect(() => {
    const timeout = setTimeout(() => setSummary(read()));
    return () => clearTimeout(timeout);
  }, [read]);

  const fetchImages = async (urls: string[]) => {
    const images = new Map<string, Blob>();
    for (const url of urls) {
      try {
        images.set(url, await fetchImageForSubstack(url));
      } catch {
        // Left as a link: the writer adds that image by hand
      }
    }
    return images;
  };

  const run = async (task: () => Promise<unknown>, done: string) => {
    setBusy(true);
    await guarded(task, done);
    setBusy(false);
  };

  const handleCopy = () =>
    run(
      async () => {
        const exported = read();
        if (!exported) {
          return;
        }
        const html = await embedImages(
          exported.html,
          await fetchImages(exported.images),
        );
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([exported.text], { type: 'text/plain' }),
          }),
        ]);
      },
      t('Copied. Paste it in the Substack editor.', {
        description: 'Toast after copying a post for Substack',
      }),
    );

  const handleImages = () =>
    run(
      async () => {
        const exported = read();
        if (!exported) {
          return;
        }
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        const images = await fetchImages(exported.images);
        let index = 0;
        for (const blob of images.values()) {
          index += 1;
          zip.file(`image-${String(index).padStart(2, '0')}.png`, blob);
        }
        if (!index) {
          throw new Error('No image could be read.');
        }
        download(
          `${title || 'post'}-images.zip`,
          await zip.generateAsync({ type: 'blob' }),
        );
      },
      t('Images downloaded.', {
        description: 'Toast after downloading the images of a post',
      }),
    );

  return (
    <Box $gap="md">
      <Section
        title={t('Hand off to Substack', {
          description: 'Title of the Substack export',
        })}
        hint={t(
          'Copies the post as clean rich text, images included at Substack width. Paste it in a new Substack post. If an image does not come through, use the image download and drop it in place.',
          { description: 'Explanation of the Substack export' },
        )}
      >
        {summary && (
          <Hint>
            {t(
              '{{images}} images, {{footnotes}} footnotes, paywall marker: {{paywall}}.',
              {
                images: summary.images.length,
                footnotes: summary.footnotes,
                paywall: summary.hasPaywall
                  ? t('yes', { description: 'Affirmative answer' })
                  : t('no', { description: 'Negative answer' }),
                description: 'Summary of what the Substack export holds',
              },
            )}
          </Hint>
        )}
        {summary?.warnings.includes('table') && (
          <Hint>
            {t(
              'This post has a table. Substack has no tables: turn it into a chart or an image first.',
              { description: 'Warning about tables in the Substack export' },
            )}
          </Hint>
        )}
        {summary?.warnings.includes('missing-footnote') && (
          <Hint>
            {t(
              'A footnote mark has no matching note line and was left as typed.',
              { description: 'Warning about a footnote without definition' },
            )}
          </Hint>
        )}
        <Box $direction="row" $gap="xs" $wrap="wrap">
          <Button
            size="small"
            disabled={busy || !summary}
            onClick={() => void handleCopy()}
          >
            {t('Copy for Substack', {
              description: 'Button copying the post for Substack',
            })}
          </Button>
          <Button
            size="small"
            variant="secondary"
            disabled={busy || !summary?.images.length}
            onClick={() => void handleImages()}
          >
            {t('Download images (.zip)', {
              description: 'Button downloading the images of the post',
            })}
          </Button>
        </Box>
      </Section>

      <Section
        title={t('While writing', {
          description: 'Title of the writing conventions for the export',
        })}
      >
        <Hint>
          {t(
            'Paywall: put {{marker}} alone on a line. It becomes a visible marker where you insert the Substack paywall.',
            {
              marker: PAYWALL_MARKER,
              description: 'How to mark the paywall while writing',
            },
          )}
        </Hint>
        <Hint>
          {t(
            'Footnotes: type [^1] in the text and, anywhere, a line starting with "[^1]: your note". They are numbered and listed at the end.',
            { description: 'How to write footnotes for the export' },
          )}
        </Hint>
      </Section>
    </Box>
  );
};
