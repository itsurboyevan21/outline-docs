import { PackageManifest } from '../types';

export const HOW_EVAN_WRITES = 'how-evan-writes';

/**
 * The first package: the writing tools the editor ships with. Every one of
 * them sits behind a switch, so a writer can bend the editor to how they
 * work. Their names and descriptions are in `WorkshopModal`.
 */
export const howEvanWrites = {
  id: HOW_EVAN_WRITES,
  version: '1.0.0',
  builtIn: true,
  features: [
    { id: 'pull' },
    { id: 'shelf' },
    { id: 'charts' },
    { id: 'logos', requires: ['charts'] },
    { id: 'style' },
    { id: 'agent' },
    { id: 'check' },
    { id: 'publish' },
  ],
} as const satisfies PackageManifest;

export type FeatureId = (typeof howEvanWrites.features)[number]['id'];
