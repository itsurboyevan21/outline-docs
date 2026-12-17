import { useEffect, useMemo } from 'react';

import { useAuth } from '@/features/auth';

import { useWorkshopProfile } from '../api/workshop';
import { FeatureId, HOW_EVAN_WRITES } from '../packages';
import { useWorkshopCacheStore } from '../stores/useWorkshopStore';
import { featuresOn } from '../utils/profile';

/** The settings of the writer: from the server, else as last seen here. */
export const useWorkshopSettings = () => {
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

/**
 * Which writing tools are on for the writer. Every place a tool shows up
 * asks here first, so turning one off removes it from the whole editor.
 */
export const useFeatures = () => {
  const settings = useWorkshopSettings();
  return useMemo(() => {
    const on = featuresOn(settings, HOW_EVAN_WRITES);
    return { has: (feature: FeatureId) => on.has(feature) };
  }, [settings]);
};
