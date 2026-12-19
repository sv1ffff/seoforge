import type { RouteEntry, SiteInfo } from './types.js';
import { escapeXml } from './xml.js';
import { resolveUrl, toIsoDate } from './url.js';

export interface FeedItem {
  title: string;
  url: string;
  description?: string;
  /** Full item body. Used by RSS `content:encoded` and Atom `content`. */
  content?: string;
  published?: string | Date;
  updated?: string | Date;
  author?: string;
  categories?: string[];
  /** Stable identifier. Defaults to the item URL. */
  id?: string;
}

export interface FeedOptions {
  site: SiteInfo;
  /** Items come from routes when `items` is not given. */
  routes?: RouteEntry[];
  items?: FeedItem[];
  /** Feed title. Defaults to the site name. */
  title?: string;
  description?: string;
  language?: string;
  /** Absolute URL of the feed itself, used for the Atom self link. */
  feedUrl?: string;
  author?: { name: string; email?: string; url?: string };
  copyright?: string;
  /** Most recent N items. Default: every item. */
  limit?: number;
  /** Only include items with a date. Default true. */
  requireDate?: boolean;
}

/** Routes to feed items. Routes without a title are skipped. */
export function itemsFromRoutes(site: SiteInfo, routes: RouteEntry[]): FeedItem[] {
  const items: FeedItem[] = [];
  for (const route of routes) {
    if (route.exclude || !route.title) continue;
    const date = toIsoDate(route.lastmod);
    items.push({
      title: route.title,
      url: resolveUrl(site.url, route.url),
      ...(route.description ? { description: route.description } : {}),
      ...(route.content ? { content: route.content } : {}),
      ...(date ? { published: date, updated: date } : {}),
    });
  }
  return items;
}

function resolveItems(options: FeedOptions): FeedItem[] {
  const items = options.items ?? itemsFromRoutes(options.site, options.routes ?? []);
  const requireDate = options.requireDate ?? true;
  const filtered = items
    .filter((item) => !requireDate || item.published !== undefined || item.updated !== undefined)
    .map((item) => ({ ...item, url: resolveUrl(options.site.url, item.url) }));

  const sorted = [...filtered].sort((left, right) => {
    const leftDate = toIsoDate(left.updated ?? left.published) ?? '';
    const rightDate = toIsoDate(right.updated ?? right.published) ?? '';
    return rightDate.localeCompare(leftDate);
  });

  return options.limit !== undefined ? sorted.slice(0, options.limit) : sorted;
}

/** RFC 822 date, which is what RSS 2.0 expects. */
export function rfc822Date(value: string | Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  const iso = toIsoDate(value);
  if (!iso) return undefined;
  return new Date(iso).toUTCString();
}

function tag(name: string, value: string | undefined): string {
  if (value === undefined || value === '') return '';
  return `<${name}>${escapeXml(value)}</${name}>`;
}

/**
 * Builds an RSS 2.0 feed. Dates are sorted newest first, which is what readers
 * expect even when the input list is not sorted.
 */
export function buildRssFeed(options: FeedOptions): string {
  const { site } = options;
  const items = resolveItems(options);
  const feedUrl = options.feedUrl ? resolveUrl(site.url, options.feedUrl) : undefined;
  const lastBuild = items[0] ? rfc822Date(items[0].updated ?? items[0].published) : undefined;

  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  const namespaces = ['xmlns:content="http://purl.org/rss/1.0/modules/content/"'];
  if (feedUrl) namespaces.push('xmlns:atom="http://www.w3.org/2005/Atom"');
  lines.push(`<rss version="2.0" ${namespaces.join(' ')}>`, '  <channel>');

  const channel = [
    tag('title', options.title ?? site.name),
    tag('link', site.url),
    tag('description', options.description ?? site.description ?? site.name),
    tag('language', options.language ?? site.locale),
    tag('copyright', options.copyright),
    lastBuild ? `<lastBuildDate>${lastBuild}</lastBuildDate>` : '',
    '<generator>seoforge</generator>',
    feedUrl ? `<atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />` : '',
  ].filter(Boolean);
  for (const line of channel) lines.push(`    ${line}`);

  for (const item of items) {
    lines.push('    <item>');
    const entry = [
      tag('title', item.title),
      tag('link', item.url),
      `<guid isPermaLink="${item.id ? 'false' : 'true'}">${escapeXml(item.id ?? item.url)}</guid>`,
      tag('description', item.description),
      tag('author', item.author),
      rfc822Date(item.published) ? `<pubDate>${rfc822Date(item.published)}</pubDate>` : '',
      item.categories?.map((category) => tag('category', category)).join('') ?? '',
      item.content ? `<content:encoded>${escapeXml(item.content)}</content:encoded>` : '',
    ].filter(Boolean);
    for (const line of entry) lines.push(`      ${line}`);
    lines.push('    </item>');
  }

  lines.push('  </channel>', '</rss>', '');
  return lines.join('\n');
}

/**
 * Builds an Atom 1.0 feed. Atom requires an `updated` value on the feed itself,
 * so the newest item date is used when one exists.
 */
export function buildAtomFeed(options: FeedOptions): string {
  const { site } = options;
  const items = resolveItems(options);
  const feedUrl = options.feedUrl ? resolveUrl(site.url, options.feedUrl) : resolveUrl(site.url, '/feed.xml');
  const updated = toIsoDate(items[0]?.updated ?? items[0]?.published) ?? new Date(0).toISOString();
  const author = options.author;
  const language = options.language ?? site.locale;
  const description = options.description ?? site.description;

  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  lines.push('<feed xmlns="http://www.w3.org/2005/Atom">');
  const head = [
    `<id>${escapeXml(feedUrl)}</id>`,
    tag('title', options.title ?? site.name),
    `<updated>${updated}</updated>`,
    `<link rel="self" type="application/atom+xml" href="${escapeXml(feedUrl)}" />`,
    `<link rel="alternate" type="text/html" href="${escapeXml(site.url)}" />`,
    author
      ? `<author><name>${escapeXml(author.name)}</name>${author.email ? `<email>${escapeXml(author.email)}</email>` : ''}${
          author.url ? `<uri>${escapeXml(author.url)}</uri>` : ''
        }</author>`
      : '',
    tag('rights', options.copyright),
    language ? `<lang>${escapeXml(language)}</lang>` : '',
    description ? `<subtitle>${escapeXml(description)}</subtitle>` : '',
  ].filter(Boolean);
  for (const line of head) lines.push(`  ${line}`);

  for (const item of items) {
    const itemUpdated = toIsoDate(item.updated ?? item.published) ?? updated;
    lines.push('  <entry>');
    const entry = [
      `<id>${escapeXml(item.id ?? item.url)}</id>`,
      tag('title', item.title),
      `<updated>${itemUpdated}</updated>`,
      item.published ? `<published>${toIsoDate(item.published)}</published>` : '',
      `<link rel="alternate" type="text/html" href="${escapeXml(item.url)}" />`,
      item.author ? `<author><name>${escapeXml(item.author)}</name></author>` : '',
      item.description ? `<summary>${escapeXml(item.description)}</summary>` : '',
      item.content ? `<content type="html">${escapeXml(item.content)}</content>` : '',
      item.categories?.map((category) => `<category term="${escapeXml(category)}" />`).join('') ?? '',
    ].filter(Boolean);
    for (const line of entry) lines.push(`    ${line}`);
    lines.push('  </entry>');
  }

  lines.push('</feed>', '');
  return lines.join('\n');
}
