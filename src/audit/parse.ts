import { decodeEntities } from '../check.js';

export interface ParsedDocument {
  title?: string;
  description?: string;
  canonical?: string;
  alternates: Record<string, string>;
  robotsMeta?: string;
  ogTitle?: string;
  ogImage?: string;
  twitterCard?: string;
  lang?: string;
  viewport?: string;
  h1: string[];
  images: { total: number; missingAlt: number };
  links: string[];
  externalLinks: string[];
  jsonLd: unknown[];
  wordCount: number;
  noindex: boolean;
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = tag.replace(/^<\s*[a-z-]+/i, '').replace(/\/?>$/, '');
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    out[match[1]!.toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return out;
}

function stripTags(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ');
}

/** Counts words in the visible text. Numbers and short tokens count. */
export function countWords(html: string): number {
  return stripTags(html)
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function resolveLink(base: string, href: string): string | undefined {
  try {
    const url = new URL(href, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

/**
 * Pulls everything the audit needs out of one HTML document. Attribute order,
 * quoting style and entity encoding are all handled.
 */
export function parseDocument(html: string, baseUrl: string): ParsedDocument {
  const doc: ParsedDocument = {
    alternates: {},
    h1: [],
    images: { total: 0, missingAlt: 0 },
    links: [],
    externalLinks: [],
    jsonLd: [],
    wordCount: countWords(html),
    noindex: false,
  };

  const origin = new URL(baseUrl).origin;
  const seenLinks = new Set<string>();

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (titleMatch) doc.title = decodeEntities(titleMatch[1]!.replace(/\s+/g, ' ').trim());

  const htmlTag = /<html\b[^>]*>/i.exec(html);
  if (htmlTag) {
    const attrs = attributes(htmlTag[0]);
    if (attrs.lang) doc.lang = attrs.lang;
  }

  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    const name = attrs.name?.toLowerCase();
    const property = attrs.property?.toLowerCase();
    if (name === 'description' && attrs.content) doc.description = attrs.content;
    else if (name === 'robots' && attrs.content) {
      doc.robotsMeta = attrs.content;
      if (/noindex/i.test(attrs.content)) doc.noindex = true;
    } else if (name === 'viewport' && attrs.content) doc.viewport = attrs.content;
    else if (name === 'twitter:card' && attrs.content) doc.twitterCard = attrs.content;
    else if (property === 'og:title' && attrs.content) doc.ogTitle = attrs.content;
    else if (property === 'og:image' && attrs.content) doc.ogImage = attrs.content;
  }

  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    const rel = attrs.rel?.toLowerCase();
    if (rel === 'canonical' && attrs.href) doc.canonical = attrs.href;
    else if (rel === 'alternate' && attrs.hreflang && attrs.href) {
      doc.alternates[attrs.hreflang.toLowerCase()] = attrs.href;
    }
  }

  for (const tag of html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) ?? []) {
    const text = stripTags(tag).replace(/\s+/g, ' ').trim();
    if (text) doc.h1.push(text);
  }

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    doc.images.total += 1;
    const attrs = attributes(tag);
    if (attrs.alt === undefined || attrs.alt.trim() === '') doc.images.missingAlt += 1;
  }

  for (const tag of html.match(/<a\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    const href = attrs.href;
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    const resolved = resolveLink(baseUrl, href);
    if (!resolved || seenLinks.has(resolved)) continue;
    seenLinks.add(resolved);
    if (new URL(resolved).origin === origin) doc.links.push(resolved);
    else doc.externalLinks.push(resolved);
  }

  const scriptPattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let script: RegExpExecArray | null;
  while ((script = scriptPattern.exec(html)) !== null) {
    const body = script[1]?.trim();
    if (!body) continue;
    try {
      doc.jsonLd.push(JSON.parse(body) as unknown);
    } catch {
      doc.jsonLd.push({ __parseError: true });
    }
  }

  return doc;
}

/** Every `@type` in a JSON-LD block, flattening `@graph` and arrays. */
export function jsonLdTypes(blocks: unknown[]): string[] {
  const types: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const node = value as Record<string, unknown>;
    const type = node['@type'];
    if (typeof type === 'string') types.push(type);
    else if (Array.isArray(type)) {
      for (const entry of type) if (typeof entry === 'string') types.push(entry);
    }
    if (Array.isArray(node['@graph'])) visit(node['@graph']);
  };
  blocks.forEach(visit);
  return types;
}
