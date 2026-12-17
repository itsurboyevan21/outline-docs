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
  recipes?: Recipe[];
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

/**
 * A command of the slash menu made without code: an instruction for the
 * writer's own model, or a text inserted as is.
 */
export interface Recipe {
  id: string;
  name: string;
  description: string;
  kind: 'ask' | 'template';
  /** What of the draft the model is given. */
  input: 'none' | 'paragraph';
  /** More to give the model: the datasets and research of the post. */
  source: { kind: 'shelf' } | null;
  /** The instruction, or the Markdown of the template. */
  prompt: string;
  output: 'text' | 'list' | 'table';
}

export type RecipeChange =
  { action: 'add'; recipe: Recipe } | { action: 'remove'; id: string };

/** A change suggested by the writer's agent or the interview, waiting. */
export interface WorkshopProposal {
  id: string;
  summary: string;
  reason: string;
  switches: ProposedSwitch[];
  recipes: RecipeChange[];
  about: string | null;
  /** The setup of the writer with this proposal applied. */
  settings: WorkshopSettings;
  created_at: string;
}

export type ProposalInput = Pick<WorkshopProposal, 'summary'> &
  Partial<Pick<WorkshopProposal, 'reason' | 'switches' | 'recipes' | 'about'>>;
