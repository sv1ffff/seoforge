import type { JsonLdNode } from '../types.js';
import { SCHEMA_CONTEXT, clean } from './schema.js';

export interface JsonLdGraph {
  '@context': string;
  '@graph': JsonLdNode[];
}

function toArray(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function mergeNode(existing: JsonLdNode, incoming: JsonLdNode): JsonLdNode {
  const merged: Record<string, unknown> = { ...existing };

  for (const [key, value] of Object.entries(incoming)) {
    if (key === '@context') continue;
    if (key === '@type') {
      const types = new Set<string>([...toArray(existing['@type']), ...toArray(value as string | string[])]);
      merged['@type'] = types.size === 1 ? [...types][0] : [...types];
      continue;
    }
    const current = merged[key];
    if (Array.isArray(current) && Array.isArray(value)) {
      merged[key] = [...current, ...value];
      continue;
    }
    merged[key] = value;
  }

  return merged as JsonLdNode;
}

/**
 * Combines nodes into one graph with a single `@context`. Nodes that share an
 * `@id` are merged instead of repeated, which is what Google's parser expects
 * when you describe the same entity from two places (site footer and article).
 */
export function jsonLdGraph(
  nodes: Array<JsonLdNode | undefined | null>,
  context: string = SCHEMA_CONTEXT,
): JsonLdGraph {
  const order: string[] = [];
  const byId = new Map<string, JsonLdNode>();
  const anonymous: JsonLdNode[] = [];

  for (const node of nodes) {
    if (!node) continue;
    const copy = { ...node } as JsonLdNode;
    delete (copy as Record<string, unknown>)['@context'];
    const id = typeof copy['@id'] === 'string' ? copy['@id'] : undefined;
    if (!id) {
      anonymous.push(copy);
      continue;
    }
    const existing = byId.get(id);
    if (existing) byId.set(id, mergeNode(existing, copy));
    else {
      byId.set(id, copy);
      order.push(id);
    }
  }

  return clean({
    '@context': context,
    '@graph': [...order.map((id) => byId.get(id)!), ...anonymous],
  });
}

/**
 * Serializes JSON-LD for a `<script type="application/ld+json">` tag. `<` is
 * escaped so a string in the data can never close the script early.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, '\\u003c');
}

/** Wraps serialized JSON-LD in its script tag. */
export function jsonLdScriptTag(value: unknown): string {
  return `<script type="application/ld+json">${serializeJsonLd(value)}</script>`;
}
