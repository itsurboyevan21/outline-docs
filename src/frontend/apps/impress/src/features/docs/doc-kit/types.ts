export type Cell = string | number | null;

export type ShelfKind = 'dataset' | 'document';

/** A dataset or research document kept behind the draft. */
export interface ShelfSource {
  id: string;
  /** The post it belongs to, or null for the permanent library. */
  document: string | null;
  kind: ShelfKind;
  name: string;
  description: string;
  /** Where the data comes from, as the writer wants it cited. */
  source: string;
  columns: string[];
  rows: Cell[][];
  text: string;
  created_at: string;
  updated_at: string;
}

export type ShelfSourceInput = Pick<
  ShelfSource,
  'document' | 'kind' | 'name' | 'description' | 'source' | 'columns' | 'rows'
> & { text?: string };

export interface Logo {
  id: string;
  name: string;
  aliases: string[];
  /** Data URLs. */
  light: string;
  dark: string;
}

export type ChartStatus = 'pending' | 'done' | 'failed';
export type ChartRoute = 'key' | 'agent';

export interface ChartData {
  name?: string;
  source?: string;
  columns?: string[];
  rows?: Cell[][];
}

/** A chart of the library, or a request for one. */
export interface Chart {
  id: string;
  document: string | null;
  shelf_source: string | null;
  status: ChartStatus;
  route: ChartRoute;
  title: string;
  passage: string;
  note: string;
  outline_item_id: string;
  outline_item_text: string;
  data: ChartData;
  /** The recipe: the drawing as the chart maker returned it. */
  svg: string;
  image_url: string;
  missing_logos: string[];
  error: string;
  created_at: string;
  updated_at: string;
}

export interface StylePack {
  id: string;
  name: string;
  /** The writer's own chart skill (a SKILL.md), handed over as is. */
  skill: string;
  /** Markdown skeleton of a post. */
  post_template: string;
  is_active: boolean;
}

export type TrailKind = 'outline' | 'dataset' | 'chart';

/** Where blocks of the draft come from. Never shown in the document. */
export interface TrailEntry {
  id: string;
  block_ids: string[];
  kind: TrailKind;
  /** Id of the outline point, dataset or chart. */
  ref: string;
  label: string;
  /** The source text, to trace figures back to it. */
  text: string;
  at?: string;
}

export interface Trail {
  id: string | null;
  entries: TrailEntry[];
}

export interface AgentToken {
  id: string;
  name: string;
  prefix: string;
  last_used_at: string | null;
  created_at: string;
  /** Only in the answer to its creation. */
  key?: string;
}

/** A style pack as exported to a file, logos included. */
export interface StylePackFile {
  format: 'docs-style-pack';
  version: 1;
  name: string;
  skill: string;
  post_template: string;
  logos: Pick<Logo, 'name' | 'aliases' | 'light' | 'dark'>[];
}
