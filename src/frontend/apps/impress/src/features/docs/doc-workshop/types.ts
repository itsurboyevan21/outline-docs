/** One switchable feature of a package. */
export interface PackageFeature {
  id: string;
  /** Features of the same package this one cannot work without. */
  requires?: string[];
}

/** What a package declares about itself. */
export interface PackageManifest {
  id: string;
  version: string;
  /** Built-in packages ship with the editor and cannot be removed. */
  builtIn: boolean;
  features: PackageFeature[];
}

/** What a writer changed in one package: only what differs from its defaults. */
export interface PackageState {
  enabled?: boolean;
  features?: Record<string, boolean>;
}

/** The settings file of a writer, as kept by the backend. */
export interface WorkshopSettings {
  schema?: number;
  packages?: Record<string, PackageState>;
  [key: string]: unknown;
}

export interface WorkshopProfile {
  settings: WorkshopSettings;
  /** "How I write": drafted by the interview, edited by the writer. */
  about?: string;
  updated_at: string | null;
}

/** A setup carried from one account to another, as one file. */
export interface SetupFile {
  format: 'docs-setup';
  version: 1;
  exported_at: string;
  settings: WorkshopSettings;
  /** Who draws the charts: kept in the browser, so carried along. */
  chart_route?: 'key' | 'agent';
}

/** An entry of the history of the settings. */
export interface WorkshopChange {
  id: string;
  number: number;
  summary: string;
  source: 'writer' | 'agent' | 'package';
  kind: 'change' | 'undo' | 'restore';
  target_number: number | null;
  created_at: string;
}

/** Settings proposed to the writer, on until they keep or drop them. */
export interface WorkshopTrial {
  settings: WorkshopSettings;
  summary: string;
  /** The proposal being tried, when the settings come from one. */
  proposalId?: string;
}

/** One switch a proposal sets. No feature means the whole package. */
export interface ProposedSwitch {
  package: string;
  feature?: string | null;
  on: boolean;
}

/** A change suggested by the writer's agent or the interview, waiting. */
export interface WorkshopProposal {
  id: string;
  summary: string;
  reason: string;
  switches: ProposedSwitch[];
  about: string | null;
  /** The setup of the writer with this proposal applied. */
  settings: WorkshopSettings;
  created_at: string;
}

export type ProposalInput = Pick<WorkshopProposal, 'summary'> &
  Partial<Pick<WorkshopProposal, 'reason' | 'switches' | 'about'>>;
