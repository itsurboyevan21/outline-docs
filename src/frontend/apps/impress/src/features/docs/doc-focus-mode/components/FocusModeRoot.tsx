import { useEffect, useLayoutEffect, useState } from 'react';
import { createGlobalStyle } from 'styled-components';

import { usePresenterStore } from '@/docs/doc-presenter/stores';
import { MAIN_LAYOUT_ID } from '@/layouts/conf';

import { useFocusModeShortcuts } from '../hooks/useFocusModeShortcuts';
import { useFocusModeStore } from '../stores/useFocusModeStore';

import { FocusModeControls } from './FocusModeControls';
import { ForestMargin } from './ForestMargin';

/** The max width of the editor column (see `DocEditorContainer`). */
const COLUMN_WIDTH = 868;
/** Under this, a margin is too thin for trees. */
const MIN_MARGIN_WIDTH = 72;
const NIGHT = '#0d1422';

/**
 * The focus mode restyles the page from the outside, through one attribute on
 * `<html>`, so that the editor and the layout do not have to know about it.
 */
const FocusModeStyle = createGlobalStyle`
  @keyframes focus-mode-forest-rise {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  html[data-focus-mode='on'] {
    body {
      background: ${NIGHT};
    }

    /* Only the page stays */
    .--docs--resizable-left-panel,
    .--docs--left-panel,
    .--docs--right-panel,
    [data-panel-resize-handle-id] {
      display: none !important;
    }

    #${MAIN_LAYOUT_ID} {
      /* The lights dim */
      --c--contextuals--background--surface--primary: ${NIGHT};
      --c--contextuals--content--semantic--neutral--primary: #d5dbe6;
      --c--contextuals--content--semantic--neutral--secondary: #a7b1c2;
      --c--contextuals--content--semantic--neutral--tertiary: #76839a;
      --c--contextuals--border--surface--primary: #26344a;

      background: ${NIGHT};
      color: #d5dbe6;
      scrollbar-width: none;
      transition: background-color 900ms ease-out;
    }

    .--docs--main-layout {
      background: ${NIGHT};
    }

    .bn-root[data-color-scheme] {
      --bn-colors-editor-background: transparent;
      --bn-colors-editor-text: #d5dbe6;
    }

    /* Out of sight, but still there for the keyboard and for find & replace */
    .--docs--floating-bar {
      opacity: 0;
      pointer-events: none;
      transition: opacity 200ms ease-out;

      &::before {
        display: none;
      }

      &:focus-within {
        opacity: 1;
        pointer-events: auto;
      }
    }

    .--docs--focus-mode-forest {
      position: fixed;
      top: 0;
      z-index: 20;
      pointer-events: none;
      image-rendering: pixelated;
      animation: focus-mode-forest-rise 1400ms ease-out;
    }

    @media (prefers-reduced-motion: reduce) {
      #${MAIN_LAYOUT_ID} {
        transition: none;
      }

      .--docs--focus-mode-forest {
        animation: none;
      }
    }

    @media print {
      .--docs--focus-mode-forest,
      .--docs--focus-mode-controls {
        display: none;
      }
    }
  }
`;

const useViewportSize = () => {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));

  useEffect(() => {
    const update = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return size;
};

const FocusModeScene = () => {
  const { width, height } = useViewportSize();
  const margin = Math.floor((width - COLUMN_WIDTH) / 2);

  useLayoutEffect(() => {
    document.documentElement.dataset.focusMode = 'on';
    return () => {
      delete document.documentElement.dataset.focusMode;
    };
  }, []);

  return (
    <>
      <FocusModeStyle />
      {margin >= MIN_MARGIN_WIDTH && (
        <>
          <ForestMargin side="left" width={margin} height={height} />
          <ForestMargin side="right" width={margin} height={height} />
        </>
      )}
      <FocusModeControls />
    </>
  );
};

/**
 * Mounted once on the document page: listens for the shortcut, and shows the
 * forest, the dimmed page and the music controls while the focus mode is on.
 */
export const FocusModeRoot = () => {
  const isOn = useFocusModeStore((state) => state.isOn);
  const isPresenting = usePresenterStore((state) => state.isOpen);
  useFocusModeShortcuts(!isPresenting);

  // The presentation has its own full screen
  useEffect(() => {
    if (isPresenting) {
      useFocusModeStore.getState().exit();
    }
  }, [isPresenting]);

  // Leaving the document leaves the forest
  useEffect(() => {
    return () => {
      useFocusModeStore.getState().exit();
    };
  }, []);

  if (!isOn) {
    return null;
  }

  return <FocusModeScene />;
};
