import { useEffect, useMemo } from 'react';

import { useAuth } from '@/features/auth';

import { useWorkshopProfile } from '../api/workshop';
import { FeatureId, HOW_EVAN_WRITES } from '../packages';
import {
  readSafeModeParam,
  useWorkshopCacheStore,
  useWorkshopSessionStore,
} from '../stores/useWorkshopStore';
import { featuresOn } from '../utils/profile';

/** The settings the writer saved: from the server, else as last seen here. */
export const useSavedWorkshopSettings = () => {
  const { user, authenticated } = useAuth();
  const { data } = useWorkshopProfile(authenticated);
  const userId = user?.id;
  const cached = useWorkshopCacheStore((state) =>
    userId ? state.settings[userId] : undefined,
  );
  const remember = useWorkshopCacheStore((state) => state.remember);

  useEffect(() => {
    if (userId && data) {
      remember(userId, data.settings);
    }
  }, [userId, data, remember]);

  return data?.settings ?? cached;
};

/** The settings in force: those being tried, else the saved ones. */
export const useWorkshopSettings = () => {
  const saved = useSavedWorkshopSettings();
  const trial = useWorkshopSessionStore((state) => state.trial);
  return trial?.settings ?? saved;
};

/** Whether safe mode is on, started from the workshop or from the address. */
export const useSafeMode = () => {
  const safeMode = useWorkshopSessionStore((state) => state.safeMode);
  const setSafeMode = useWorkshopSessionStore((state) => state.setSafeMode);

  useEffect(() => {
    const asked = readSafeModeParam(window.location.search);
    if (asked !== undefined) {
      setSafeMode(asked);
    }
  }, [setSafeMode]);

  return safeMode;
};

/**
 * Which writing tools are on for the writer. Every place a tool shows up
 * asks here first, so turning one off removes it from the whole editor.
 */
export const useFeatures = () => {
  const settings = useWorkshopSettings();
  const safeMode = useSafeMode();
  return useMemo(() => {
    const on = safeMode
      ? new Set<string>()
      : featuresOn(settings, HOW_EVAN_WRITES);
    return { has: (feature: FeatureId) => on.has(feature) };
  }, [settings, safeMode]);
};
