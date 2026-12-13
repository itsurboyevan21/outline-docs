import { useEffect } from 'react';

import { Box } from '@/components';
import { CardFloatingBar, FloatingBar } from '@/components/FloatingBar';
import { FindReplace } from '@/docs/doc-find-replace/components/FindReplace';
import { useFindReplaceStore } from '@/docs/doc-find-replace/stores/useFindReplaceStore';
import { DocToolBox } from '@/docs/doc-management/components/DocToolBox';
import { useDocStore } from '@/docs/doc-management/stores/useDocStore';
import {
  OutlinePull,
  OutlinePullButton,
  OutlineSettingsModal,
  useOutlinePullStore,
} from '@/docs/doc-outline';
import { DocShareButton } from '@/docs/doc-share/components/DocShareButton';
import { useAuth } from '@/features/auth';
import { RightPanelCollapseButton } from '@/features/right-panel/components/RightPanelCollapseButton';

import { DocLeftPanelCollapseButton } from './DocLeftPanelCollapseButton';

export const DocFloatingBar = () => {
  const currentDoc = useDocStore((state) => state.currentDoc);
  const isDeletedDoc = !!currentDoc?.deleted_at;
  const isFindReplaceOpen = useFindReplaceStore((state) => state.isOpen);
  const { authenticated } = useAuth();
  const isOutlineOpen = useOutlinePullStore((state) => state.isOpen);
  const isOutlineSettingsOpen = useOutlinePullStore(
    (state) => state.isSettingsOpen,
  );
  const docId = currentDoc?.id;
  useEffect(() => {
    // The picker and the settings belong to one document
    return () => {
      useOutlinePullStore.getState().close();
      useOutlinePullStore.getState().closeSettings();
    };
  }, [docId]);

  // The outline is a private writing aid: only for signed-in editors
  const canUseOutline =
    authenticated && !isDeletedDoc && !!currentDoc?.abilities.update;

  return (
    <FloatingBar>
      <DocLeftPanelCollapseButton />
      {isFindReplaceOpen ? (
        <FindReplace />
      ) : canUseOutline && isOutlineOpen && currentDoc ? (
        <OutlinePull docId={currentDoc.id} />
      ) : (
        <Box $direction="row" $align="center" $gap="2xs">
          {canUseOutline && currentDoc && (
            <OutlinePullButton docId={currentDoc.id} />
          )}
          {!isDeletedDoc && currentDoc && <DocShareButton doc={currentDoc} />}
          <CardFloatingBar>
            <RightPanelCollapseButton />
            {!isDeletedDoc && currentDoc && (
              <DocToolBox doc={currentDoc} isCurrentDoc={true} />
            )}
          </CardFloatingBar>
        </Box>
      )}
      {canUseOutline && isOutlineSettingsOpen && currentDoc && (
        <OutlineSettingsModal docId={currentDoc.id} />
      )}
    </FloatingBar>
  );
};
