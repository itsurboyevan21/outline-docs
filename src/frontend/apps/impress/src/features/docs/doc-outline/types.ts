export type OutlineItemKind = 'data' | 'chart' | 'argument';

/**
 * A loose BlockNote block, as stored with the outline. It is kept as plain
 * JSON so that an outline survives schema changes of the editor.
 */
export interface OutlineBlock {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: OutlineBlock[];
}

export interface OutlineItem {
  id: string;
  kind: OutlineItemKind;
  /** Plain text of the item, used for matching. */
  text: string;
  /** Headings and parent bullets above the item, used for matching only. */
  context: string;
  /** What gets inserted in the draft. */
  blocks: OutlineBlock[];
}

export interface Outline {
  id: string;
  source_name: string;
  items: OutlineItem[];
  used_item_ids: string[];
  created_at: string;
  updated_at: string;
}
