import { useQueryClient } from '@tanstack/react-query';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';

import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';
import { Doc } from '@/docs/doc-management/types';
import { fallbackLng } from '@/i18n/config';

import {
  buildExportModel,
  createExportContext,
  toDocx,
  toOdt,
  toPdf,
} from '../own';
import { resolveInterlinkTitles } from '../utils';
import { expandDocChildrenBlocks } from '../utils_doc_children';

/**
 * The formats built by this hook, the others are built by the export modal
 */
const FILE_EXPORT_FORMATS = ['pdf', 'docx', 'odt'];

/**
 * PDF, Word and OpenDocument exports, built by the writers of `../own`.
 */
export const useExportFiles = (doc: Doc, editor?: DocsBlockNoteEditor) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const docToBlob = async (format: string, documentTitle: string) => {
    // The export modal asks every format first: return before fetching the
    // sub-docs and the titles of the interlinks for a format built elsewhere.
    if (!editor || !FILE_EXPORT_FORMATS.includes(format)) {
      return;
    }

    const exportDocument = await expandDocChildrenBlocks(
      editor.document,
      doc.id,
      queryClient,
    );
    const interlinkTitles = await resolveInterlinkTitles(
      exportDocument,
      queryClient,
    );
    const nodes = await buildExportModel(
      exportDocument,
      createExportContext(doc.id, {
        interlinkTitles,
        imageUnavailableText: t('This image could not be exported.', {
          description:
            'Shown in an exported document in place of an image that could not be fetched',
        }),
      }),
    );

    if (format === 'pdf') {
      return toPdf(nodes, {
        title: documentTitle,
        lang: (i18next.language || fallbackLng).split('-')[0],
      });
    }
    if (format === 'docx') {
      return toDocx(nodes, { title: documentTitle });
    }
    return toOdt(nodes, { title: documentTitle });
  };

  return {
    formats: [
      {
        label: t('PDF', {
          description: 'Name of the PDF file format / editor block',
        }),
        value: 'pdf',
        labelDescription: t('.pdf', {
          description: 'File extension hint of the PDF export',
        }),
      },
      {
        label: t('Docx', {
          description: 'Name of the Microsoft Word export format',
        }),
        value: 'docx',
        labelDescription: t('.docx', {
          description: 'File extension hint of the Word export',
        }),
      },
      {
        label: t('ODT', {
          description: 'Name of the OpenDocument text export format',
        }),
        value: 'odt',
        labelDescription: t('.odt', {
          description: 'File extension hint of the OpenDocument export',
        }),
      },
    ],
    docToBlob,
  };
};
