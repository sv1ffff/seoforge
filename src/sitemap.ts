import type { SitemapOptions } from './types.js';
import { el, renderXml, type XmlElement } from './xml.js';
import { normalizeTrailingSlash, resolveUrl, toAlternatePairs, toIsoDate } from './url.js';

export const SITEMAP_MAX_URLS = 50_000;
export const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';
export const SITEMAP_IMAGE_NAMESPACE = 'http://www.google.com/schemas/sitemap-image/1.1';
export const SITEMAP_XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

const DEFAULT_FILE = 'sitemap.xml';
const DEFAULT_INDEX_FILE = 'sitemap-index.xml';

interface PreparedEntry {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
  images: Array<{ loc: string; title?: string; caption?: string; geoLocation?: string; license?: string }>;
  alternates: Array<{ hreflang: string; href: string }>;
}

function formatPriority(priority: number): string {
  if (!Number.isFinite(priority)) return '0.5';
  const clamped = Math.min(1, Math.max(0, priority));
  return Number.isInteger(clamped) ? clamped.toFixed(1) : String(clamped);
}

function prepareRoutes(options: SitemapOptions): PreparedEntry[] {
  const { siteUrl, routes } = options;
  const trailingSlash = options.trailingSlash ?? 'preserve';
  const includeAlternates = options.includeAlternates ?? true;
  const seen = new Set<string>();
  const entries: PreparedEntry[] = [];

  for (const route of routes) {
    if (route.exclude) continue;
    const loc = normalizeTrailingSlash(resolveUrl(siteUrl, route.url), trailingSlash);
    if (seen.has(loc)) continue;
    seen.add(loc);

    const entry: PreparedEntry = { loc, images: [], alternates: [] };

    const lastmod = toIsoDate(route.lastmod);
    if (lastmod) entry.lastmod = lastmod;

    const changefreq = route.changefreq ?? options.defaultChangefreq;
    if (changefreq) entry.changefreq = changefreq;

    const priority = route.priority ?? options.defaultPriority;
    if (priority !== undefined) entry.priority = formatPriority(priority);

    for (const image of route.images ?? []) {
      entry.images.push({
        loc: resolveUrl(siteUrl, image.url),
        ...(image.title ? { title: image.title } : {}),
        ...(image.caption ? { caption: image.caption } : {}),
        ...(image.geoLocation ? { geoLocation: image.geoLocation } : {}),
        ...(image.license ? { license: image.license } : {}),
      });
    }

    if (includeAlternates) {
      for (const pair of toAlternatePairs(route.alternates)) {
        entry.alternates.push({
          hreflang: pair.hreflang,
          href: normalizeTrailingSlash(resolveUrl(siteUrl, pair.href), trailingSlash),
        });
      }
    }

    entries.push(entry);
  }

  return entries;
}

function entryToXml(entry: PreparedEntry): XmlElement {
  const children: XmlElement[] = [el('loc', entry.loc)];
  if (entry.lastmod) children.push(el('lastmod', entry.lastmod));
  if (entry.changefreq) children.push(el('changefreq', entry.changefreq));
  if (entry.priority) children.push(el('priority', entry.priority));

  for (const alternate of entry.alternates) {
    children.push(
      el('xhtml:link', undefined, undefined, {
        rel: 'alternate',
        hreflang: alternate.hreflang,
        href: alternate.href,
      }),
    );
  }

  for (const image of entry.images) {
    const imageChildren: XmlElement[] = [el('image:loc', image.loc)];
    if (image.title) imageChildren.push(el('image:title', image.title));
    if (image.caption) imageChildren.push(el('image:caption', image.caption));
    if (image.geoLocation) imageChildren.push(el('image:geo_location', image.geoLocation));
    if (image.license) imageChildren.push(el('image:license', image.license));
    children.push(el('image:image', undefined, imageChildren));
  }

  return el('url', undefined, children);
}

function urlsetXml(entries: PreparedEntry[], pretty: boolean): string {
  const hasImages = entries.some((entry) => entry.images.length > 0);
  const hasAlternates = entries.some((entry) => entry.alternates.length > 0);

  const attributes: Record<string, string> = { xmlns: SITEMAP_NAMESPACE };
  if (hasImages) attributes['xmlns:image'] = SITEMAP_IMAGE_NAMESPACE;
  if (hasAlternates) attributes['xmlns:xhtml'] = SITEMAP_XHTML_NAMESPACE;

  const body = renderXml(entries.map(entryToXml), pretty);
  const open = `<urlset${Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${value}"`)
    .join('')}>`;
  const newline = pretty ? '\n' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>${newline}${open}${newline}${body}</urlset>${newline}`;
}

/**
 * Builds a single `sitemap.xml` document. Use `buildSitemapFiles` when the
 * site may have more than 50,000 URLs, since that is where the format stops.
 */
export function buildSitemap(options: SitemapOptions): string {
  return urlsetXml(prepareRoutes(options), options.pretty ?? true);
}

export interface SitemapFileSet {
  /** Every file to write, keyed by file name. */
  files: Record<string, string>;
  /** The file the robots.txt `Sitemap:` line should point at. */
  entry: string;
  /** Contents of the entry file. */
  content: string;
  /** URL count across all files. */
  urlCount: number;
}

/**
 * Builds the sitemap files for a site, splitting into an index plus chunks of
 * 50,000 URLs when needed. Files are keyed by name so an adapter can write them
 * at the site root.
 */
export function buildSitemapFiles(options: SitemapOptions): SitemapFileSet {
  const pretty = options.pretty ?? true;
  const entries = prepareRoutes(options);
  const indexFileName = options.indexFileName ?? DEFAULT_INDEX_FILE;

  if (entries.length <= SITEMAP_MAX_URLS) {
    const content = urlsetXml(entries, pretty);
    return {
      files: { [DEFAULT_FILE]: content },
      entry: DEFAULT_FILE,
      content,
      urlCount: entries.length,
    };
  }

  const files: Record<string, string> = {};
  const indexEntries: Array<{ loc: string; lastmod?: string }> = [];
  const siteUrl = options.siteUrl;
  const chunkCount = Math.ceil(entries.length / SITEMAP_MAX_URLS);

  for (let index = 0; index < chunkCount; index += 1) {
    const chunk = entries.slice(index * SITEMAP_MAX_URLS, (index + 1) * SITEMAP_MAX_URLS);
    const fileName = `sitemap-${index + 1}.xml`;
    files[fileName] = urlsetXml(chunk, pretty);
    const lastmods = chunk
      .map((entry) => entry.lastmod)
      .filter((value): value is string => Boolean(value))
      .sort();
    const newest = lastmods[lastmods.length - 1];
    indexEntries.push({ loc: resolveUrl(siteUrl, `/${fileName}`), ...(newest ? { lastmod: newest } : {}) });
  }

  const newline = pretty ? '\n' : '';
  const body = renderXml(
    indexEntries.map((entry) =>
      el('sitemap', undefined, [el('loc', entry.loc), ...(entry.lastmod ? [el('lastmod', entry.lastmod)] : [])]),
    ),
    pretty,
  );

  const content =
    `<?xml version="1.0" encoding="UTF-8"?>${newline}` +
    `<sitemapindex xmlns="${SITEMAP_NAMESPACE}">${newline}${body}</sitemapindex>${newline}`;
  files[indexFileName] = content;

  return { files, entry: indexFileName, content, urlCount: entries.length };
}

/** Flattens routes into the URLs a sitemap would contain, for checks and tests. */
export function sitemapUrls(options: SitemapOptions): string[] {
  return prepareRoutes(options).map((entry) => entry.loc);
}
