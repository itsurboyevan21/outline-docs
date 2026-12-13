import { useEffect } from 'react';

import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';
import { useFocusStore } from '@/stores/useFocusStore';

import { useOutlinePullStore } from '../stores/useOutlineStore';

export const isOutlinePullShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  event.shiftKey &&
  !event.altKey &&
  event.code === 'KeyO';

/** Ctrl/Cmd+Shift+O, while writing, opens the outline picker. */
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
      useFocusStore.getState().addLastFocus(editor.domElement ?? null);
      useOutlinePullStore.getState().open();
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [editor, enabled]);
};
