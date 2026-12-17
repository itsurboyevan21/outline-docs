import { useEffect } from 'react';

import { Box } from '@/components';
import { CardFloatingBar, FloatingBar } from '@/components/FloatingBar';
import { FindReplace } from '@/docs/doc-find-replace/components/FindReplace';
import { useFindReplaceStore } from '@/docs/doc-find-replace/stores/useFindReplaceStore';
import { KIT_TABS, KitButton, KitModal, useKitStore } from '@/docs/doc-kit';
import { DocToolBox } from '@/docs/doc-management/components/DocToolBox';
import { useDocStore } from '@/docs/doc-management/stores/useDocStore';
import {
  OutlinePullButton,
  OutlineSettingsModal,
  useOutlinePullStore,
} from '@/docs/doc-outline';
import { DocShareButton } from '@/docs/doc-share/components/DocShareButton';
import {
  WorkshopButton,
  WorkshopModal,
  useFeatures,
  useWorkshopStore,
} from '@/docs/doc-workshop';
import { useAuth } from '@/features/auth';
import { RightPanelCollapseButton } from '@/features/right-panel/components/RightPanelCollapseButton';

import { DocLeftPanelCollapseButton } from './DocLeftPanelCollapseButton';

export const DocFloatingBar = () => {
  const currentDoc = useDocStore((state) => state.currentDoc);
  const isDeletedDoc = !!currentDoc?.deleted_at;
  const isFindReplaceOpen = useFindReplaceStore((state) => state.isOpen);
  const { authenticated } = useAuth();
  const isOutlineSettingsOpen = useOutlinePullStore(
    (state) => state.isSettingsOpen,
  );
  const isKitOpen = useKitStore((state) => state.isOpen);
  const isWorkshopOpen = useWorkshopStore((state) => state.isOpen);
  const features = useFeatures();
  const docId = currentDoc?.id;
  useEffect(() => {
    // The outline settings and the kit belong to one document
    return () => {
      useOutlinePullStore.getState().closeSettings();
      useKitStore.getState().close();
      useWorkshopStore.getState().close();
    };
  }, [docId]);

  // The outline is a private writing aid: only for signed-in editors
  const canUseOutline =
    authenticated && !isDeletedDoc && !!currentDoc?.abilities.update;
  const hasKit = KIT_TABS.some((tab) => features.has(tab));

  return (
    <FloatingBar>
      <DocLeftPanelCollapseButton />
      {isFindReplaceOpen ? (
        <FindReplace />
      ) : (
        <Box $direction="row" $align="center" $gap="2xs">
          {canUseOutline && currentDoc && features.has('pull') && (
            <OutlinePullButton docId={currentDoc.id} />
          )}
          {canUseOutline && currentDoc && hasKit && <KitButton />}
          {canUseOutline && currentDoc && <WorkshopButton />}
          {!isDeletedDoc && currentDoc && <DocShareButton doc={currentDoc} />}
          <CardFloatingBar>
            <RightPanelCollapseButton />
            {!isDeletedDoc && currentDoc && (
              <DocToolBox doc={currentDoc} isCurrentDoc={true} />
            )}
          </CardFloatingBar>
        </Box>
      )}
      {canUseOutline && isWorkshopOpen && <WorkshopModal />}
      {canUseOutline &&
        isOutlineSettingsOpen &&
        currentDoc &&
        features.has('pull') && <OutlineSettingsModal docId={currentDoc.id} />}
      {canUseOutline && isKitOpen && currentDoc && hasKit && (
        <KitModal docId={currentDoc.id} title={currentDoc.title ?? ''} />
      )}
    </FloatingBar>
  );
};
