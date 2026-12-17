import { PACKAGES } from '../packages';
import { PackageManifest, SetupFile, WorkshopSettings } from '../types';

import { recipesOf } from './recipes';
import { SETTINGS_SCHEMA } from './schema';

export { SETTINGS_SCHEMA };

const findPackage = (packageId: string, packages: PackageManifest[]) =>
  packages.find((candidate) => candidate.id === packageId);

/** Whether a package is on: it is, unless the writer turned it off. */
export const isPackageOn = (
  settings: WorkshopSettings | undefined,
  packageId: string,
) => settings?.packages?.[packageId]?.enabled !== false;

/** The switch of a feature as the writer left it, whatever it depends on. */
export const isFeatureSwitchedOn = (
  settings: WorkshopSettings | undefined,
  packageId: string,
  featureId: string,
) => settings?.packages?.[packageId]?.features?.[featureId] !== false;

/**
 * Whether a feature works right now: its package is on, its switch is on and
 * so is everything it requires. A feature no package declares is off.
 */
export const isFeatureOn = (
  settings: WorkshopSettings | undefined,
  packageId: string,
  featureId: string,
  packages: PackageManifest[] = PACKAGES,
  seen: string[] = [],
): boolean => {
  const feature = findPackage(packageId, packages)?.features.find(
    (candidate) => candidate.id === featureId,
  );
  if (!feature || seen.includes(featureId)) {
    return false;
  }
  return (
    isPackageOn(settings, packageId) &&
    isFeatureSwitchedOn(settings, packageId, featureId) &&
    (feature.requires ?? []).every((required) =>
      isFeatureOn(settings, packageId, required, packages, [
        ...seen,
        featureId,
      ]),
    )
  );
};

/** The features of a package that work right now. */
export const featuresOn = (
  settings: WorkshopSettings | undefined,
  packageId: string,
  packages: PackageManifest[] = PACKAGES,
) =>
  new Set(
    (findPackage(packageId, packages)?.features ?? [])
      .filter((feature) =>
        isFeatureOn(settings, packageId, feature.id, packages),
      )
      .map((feature) => feature.id),
  );

/**
 * Flip a feature. Only what differs from the defaults is kept, so a package
 * that gains a feature later shows it to everyone who did not opt out.
 */
export const withFeature = (
  settings: WorkshopSettings | undefined,
  packageId: string,
  featureId: string,
  on: boolean,
): WorkshopSettings => {
  const state = settings?.packages?.[packageId] ?? {};
  const features = { ...state.features };
  if (on) {
    delete features[featureId];
  } else {
    features[featureId] = false;
  }
  return withPackageState(settings, packageId, { ...state, features });
};

/** Turn a whole package on or off, keeping the switches of its features. */
export const withPackage = (
  settings: WorkshopSettings | undefined,
  packageId: string,
  on: boolean,
): WorkshopSettings => {
  const state = { ...settings?.packages?.[packageId] };
  if (on) {
    delete state.enabled;
  } else {
    state.enabled = false;
  }
  return withPackageState(settings, packageId, state);
};

const withPackageState = (
  settings: WorkshopSettings | undefined,
  packageId: string,
  state: { enabled?: boolean; features?: Record<string, boolean> },
): WorkshopSettings => {
  const packages = { ...settings?.packages };
  const cleaned = { ...state };
  if (cleaned.features && !Object.keys(cleaned.features).length) {
    delete cleaned.features;
  }
  if (Object.keys(cleaned).length) {
    packages[packageId] = cleaned;
  } else {
    delete packages[packageId];
  }
  return { ...settings, schema: SETTINGS_SCHEMA, packages };
};

/** Whether the writer changed anything from the defaults. */
export const isDefaultSetup = (settings: WorkshopSettings | undefined) =>
  !Object.keys(settings?.packages ?? {}).length;

export const buildSetupFile = (
  settings: WorkshopSettings | undefined,
  chartRoute: SetupFile['chart_route'],
  now = new Date(),
): SetupFile => ({
  format: 'docs-setup',
  version: 1,
  exported_at: now.toISOString(),
  settings: { schema: SETTINGS_SCHEMA, packages: {}, ...settings },
  chart_route: chartRoute,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Read a setup file. Only switches and recipes are taken from it, and only
 * those shaped as such: a file is never trusted to carry anything else in.
 */
export const parseSetupFile = (
  text: string,
): Pick<SetupFile, 'settings' | 'chart_route'> => {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This is not a setup file.');
  }
  if (
    !isRecord(file) ||
    file.format !== 'docs-setup' ||
    !isRecord(file.settings)
  ) {
    throw new Error('This is not a setup file.');
  }
  if (file.version !== 1) {
    throw new Error('This setup file was made by a newer version.');
  }

  const packages: NonNullable<WorkshopSettings['packages']> = {};
  const source = isRecord(file.settings.packages) ? file.settings.packages : {};
  for (const [packageId, raw] of Object.entries(source)) {
    if (!isRecord(raw)) {
      continue;
    }
    const features = Object.fromEntries(
      Object.entries(isRecord(raw.features) ? raw.features : {}).filter(
        (entry): entry is [string, boolean] => entry[1] === false,
      ),
    );
    const state = {
      ...(raw.enabled === false ? { enabled: false } : {}),
      ...(Object.keys(features).length ? { features } : {}),
    };
    if (Object.keys(state).length) {
      packages[packageId] = state;
    }
  }

  // Recipes are text for the writer's model: taken when they are recipes
  const recipes = recipesOf({
    recipes: Array.isArray(file.settings.recipes) ? file.settings.recipes : [],
  });

  return {
    settings: {
      schema: SETTINGS_SCHEMA,
      packages,
      ...(recipes.length ? { recipes } : {}),
    },
    chart_route:
      file.chart_route === 'key' || file.chart_route === 'agent'
        ? file.chart_route
        : undefined,
  };
};
