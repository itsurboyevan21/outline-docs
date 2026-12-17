import { PackageManifest } from '../types';

import { howEvanWrites } from './howEvanWrites';

export * from './howEvanWrites';

/** Every package the editor knows, in the order the workshop lists them. */
export const PACKAGES: PackageManifest[] = [howEvanWrites];
