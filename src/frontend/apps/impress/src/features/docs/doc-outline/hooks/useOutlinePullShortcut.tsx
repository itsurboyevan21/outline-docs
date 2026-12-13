import { useEffect } from 'react';

import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';

import { openOutlinePullMenu } from '../components/OutlinePullMenu';

export const isOutlinePullShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  event.shiftKey &&
  !event.altKey &&
  event.code === 'KeyO';

/** Ctrl/Cmd+Shift+O, while writing, opens the outline menu at the cursor. */
export const useOutlinePullShortcut = (
  editor: DocsBlockNoteEditor | undefined,
  enabled: boolean,
) => {
  useEffect(() => {
    if (!editor || !enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOutlinePullShortcut(event) || !editor.isFocused()) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      openOutlinePullMenu(editor);
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [editor, enabled]);
};
