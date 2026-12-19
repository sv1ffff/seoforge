import type { HeadResult, Issue, JsonLdNode, MetaTag } from './types.js';
import { isAbsoluteUrl, resolveUrl } from './url.js';
import { validateSeo } from './validate.js';

export interface PageSnapshot {
  url: string;
  status: number;
  title?: string;
  description?: string;
  canonical?: string;
  alternates: Record<string, string>;
  ogImage?: string;
  robotsMeta?: string;
  jsonLd: unknown[];
}

export interface SiteFileReport {
  url: string;
  status: number;
  ok: boolean;
  notes: string[];
}

export interface PageCheck {
  page: PageSnapshot;
  issues: Issue[];
  files: {
    robotsTxt?: SiteFileReport;
    llmsTxt?: SiteFileReport;
    sitemap?: SiteFileReport;
  };
}

export interface CheckOptions {
  /** Replace the global fetch, for tests or for a proxy. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  userAgent?: string;
  /** Also fetch robots.txt, llms.txt and the sitemap. Default true. */
  siteFiles?: boolean;
}

const DEFAULT_TIMEOUT = 15_000;
const MAX_SITEMAP_CHILDREN = 10;
const DEFAULT_USER_AGENT = 'seoforge-check/0.1 (+https://github.com/sv1ffff/seoforge)';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#')) {
      const hex = entity[1] === 'x' || entity[1] === 'X';
      const code = Number.parseInt(hex ? entity.slice(2) : entity.slice(1), hex ? 16 : 10);
      // Code points outside Unicode are left as typed rather than throwing.
      return code > 0x10ffff ? match : String.fromCodePoint(code);
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Reads the attributes out of a single tag. Values may be quoted or bare. */
export function parseAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const body = tag.replace(/^<\s*[a-z-]+/i, '').replace(/\/?>$/, '');
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    const name = match[1]!.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attributes[name] = decodeEntities(value);
  }
  return attributes;
}

function tags(html: string, name: 'link' | 'meta'): Array<Record<string, string>> {
  const pattern = new RegExp(`<${name}\\b[^>]*>`, 'gi');
  return (html.match(pattern) ?? []).map((tag) => parseAttributes(tag));
}

function firstMatch(html: string, pattern: RegExp): string | undefined {
  const match = pattern.exec(html);
  return match?.[1] ? decodeEntities(match[1].trim()) : undefined;
}

/** Pulls the SEO-relevant parts out of an HTML document. */
export function parsePage(url: string, status: number, html: string): PageSnapshot {
  const snapshot: PageSnapshot = { url, status, alternates: {}, jsonLd: [] };

  const title = firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  if (title) snapshot.title = title.replace(/\s+/g, ' ').trim();

  for (const tag of tags(html, 'meta')) {
    const name = tag.name?.toLowerCase();
    if (name === 'description' && tag.content) snapshot.description = tag.content;
    else if (name === 'robots' && tag.content) snapshot.robotsMeta = tag.content;
    else if (tag.property?.toLowerCase() === 'og:image' && tag.content) snapshot.ogImage = tag.content;
  }

  for (const tag of tags(html, 'link')) {
    const rel = tag.rel?.toLowerCase();
    if (rel === 'canonical' && tag.href) snapshot.canonical = tag.href;
    else if (rel === 'alternate' && tag.hreflang && tag.href) {
      snapshot.alternates[tag.hreflang.toLowerCase()] = tag.href;
    }
  }

  const scriptPattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let script: RegExpExecArray | null;
  while ((script = scriptPattern.exec(html)) !== null) {
    const body = script[1]?.trim();
    if (!body) continue;
    try {
      snapshot.jsonLd.push(JSON.parse(body) as unknown);
    } catch {
      snapshot.jsonLd.push({ __parseError: body.slice(0, 120) });
    }
  }

  return snapshot;
}

function headFromSnapshot(snapshot: PageSnapshot): HeadResult {
  const tags: MetaTag[] = [{ tag: 'title', content: snapshot.title ?? '' }];
  if (snapshot.description) tags.push({ tag: 'meta', name: 'description', content: snapshot.description });
  if (snapshot.canonical) tags.push({ tag: 'link', rel: 'canonical', href: snapshot.canonical });
  if (snapshot.ogImage) tags.push({ tag: 'meta', property: 'og:image', content: snapshot.ogImage });
  for (const [hreflang, href] of Object.entries(snapshot.alternates)) {
    tags.push({ tag: 'link', rel: 'alternate', hreflang, href });
  }
  return {
    tags,
    html: '',
    canonical: snapshot.canonical ?? '',
    alternates: snapshot.alternates,
    robots: snapshot.robotsMeta ?? '',
    title: snapshot.title ?? '',
  };
}

function flattenJsonLd(nodes: unknown[]): JsonLdNode[] {
  const out: JsonLdNode[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const candidate = node as Record<string, unknown>;
    if (Array.isArray(candidate['@graph'])) {
      for (const child of candidate['@graph']) {
        if (child && typeof child === 'object') out.push(child as JsonLdNode);
      }
      continue;
    }
    if (Array.isArray(node)) {
      out.push(...flattenJsonLd(node));
      continue;
    }
    out.push(node as JsonLdNode);
  }
  return out;
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

function normalizeForCompare(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.origin}${path}${parsed.search}`;
  } catch {
    return url;
  }
}

/**
 * Runs the checks against one fetched page, using the same validators as the
 * build: head tags and JSON-LD go through `validateSeo`, plus checks that only
 * make sense on a live page (canonical pointing elsewhere, noindex, a sitemap
 * that does not list the page).
 */
export function checkPageSnapshot(snapshot: PageSnapshot, options: { sitemapUrls?: string[] } = {}): Issue[] {
  const siteUrl = originOf(snapshot.url);
  const head = headFromSnapshot(snapshot);
  const nodes = flattenJsonLd(snapshot.jsonLd);

  const issues: Issue[] = [];

  for (const node of snapshot.jsonLd) {
    if (node && typeof node === 'object' && '__parseError' in node) {
      issues.push({
        code: 'JSONLD_INVALID_JSON',
        severity: 'error',
        message: 'A JSON-LD block on the page is not valid JSON, so search engines ignore it.',
      });
    }
  }

  issues.push(...validateSeo({ site: { name: snapshot.title ?? siteUrl, url: siteUrl }, head, jsonLd: nodes }));

  if (snapshot.canonical) {
    const canonical = resolveUrl(snapshot.url, snapshot.canonical);
    if (!isAbsoluteUrl(snapshot.canonical)) {
      issues.push({
        code: 'RELATIVE_CANONICAL',
        severity: 'error',
        message: `The canonical is relative ("${snapshot.canonical}"). Crawlers ignore it.`,
        path: 'canonical',
      });
    }
    if (normalizeForCompare(canonical) !== normalizeForCompare(snapshot.url)) {
      issues.push({
        code: 'CANONICAL_POINTS_ELSEWHERE',
        severity: 'warning',
        message: `This page declares "${canonical}" as its canonical, so this URL is a duplicate.`,
        path: 'canonical',
      });
    }
  }

  if (snapshot.robotsMeta && /noindex/i.test(snapshot.robotsMeta)) {
    issues.push({
      code: 'PAGE_NOINDEX',
      severity: 'warning',
      message: 'The page carries a noindex robots directive, so it cannot appear in results.',
      path: 'robots',
    });
  }

  const self = normalizeForCompare(snapshot.url);
  const alternates = Object.entries(snapshot.alternates);
  if (alternates.length > 0) {
    const hasSelf = alternates.some(([, href]) => normalizeForCompare(resolveUrl(snapshot.url, href)) === self);
    if (!hasSelf) {
      issues.push({
        code: 'HREFLANG_MISSING_SELF',
        severity: 'error',
        message: 'The hreflang set on this page does not include the page itself.',
        path: 'hreflang',
      });
    }
  }

  if (options.sitemapUrls && options.sitemapUrls.length > 0) {
    const listed = options.sitemapUrls.some((entry) => normalizeForCompare(entry) === self);
    if (!listed) {
      issues.push({
        code: 'PAGE_NOT_IN_SITEMAP',
        severity: 'warning',
        message: 'The page is not listed in the sitemap.',
      });
    }
  }

  return issues;
}

async function fetchText(
  url: string,
  options: CheckOptions,
): Promise<{ status: number; body: string }> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const response = await doFetch(url, {
    headers: { 'user-agent': options.userAgent ?? DEFAULT_USER_AGENT, accept: 'text/html,*/*' },
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT),
    redirect: 'follow',
  });
  return { status: response.status, body: await response.text() };
}

function sitemapUrlsFrom(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => decodeEntities(match[0].replace(/^<loc>|<\/loc>$/g, '')));
}

/** Fetches a page and returns the parts the checks need. */
export async function fetchPage(url: string, options: CheckOptions = {}): Promise<PageSnapshot> {
  const { status, body } = await fetchText(url, options);
  return parsePage(url, status, body);
}

/**
 * Checks a live page: canonical, hreflang, JSON-LD, robots meta, plus robots.txt,
 * llms.txt and the sitemap when they are reachable.
 */
export async function checkPage(url: string, options: CheckOptions = {}): Promise<PageCheck> {
  const snapshot = await fetchPage(url, options);
  const origin = new URL(url).origin;
  const files: PageCheck['files'] = {};
  let sitemapUrls: string[] | undefined;

  if (options.siteFiles !== false) {
    try {
      const robots = await fetchText(resolveUrl(origin, '/robots.txt'), options);
      const notes: string[] = [];
      const sitemaps = [...robots.body.matchAll(/^sitemap:\s*(\S+)/gim)].map((match) =>
        match[0].replace(/^sitemap:\s*/i, ''),
      );
      notes.push(sitemaps.length > 0 ? `sitemaps: ${sitemaps.join(', ')}` : 'no sitemap line');
      const aiAgents = [...robots.body.matchAll(/^user-agent:\s*(.+)$/gim)]
        .map((match) => match[0].replace(/^user-agent:\s*/i, '').trim())
        .filter((agent) => agent !== '*');
      notes.push(aiAgents.length > 0 ? `named agents: ${aiAgents.length}` : 'no named agents');
      files.robotsTxt = { url: resolveUrl(origin, '/robots.txt'), status: robots.status, ok: robots.status === 200, notes };

      if (sitemaps[0]) {
        const sitemap = await fetchText(resolveUrl(origin, sitemaps[0]), options);
        sitemapUrls = sitemapUrlsFrom(sitemap.body);
        const isIndex = sitemap.body.includes('<sitemapindex');
        if (isIndex) {
          const collected: string[] = [];
          for (const child of sitemapUrls.slice(0, MAX_SITEMAP_CHILDREN)) {
            try {
              const childSitemap = await fetchText(resolveUrl(origin, child), options);
              if (childSitemap.status === 200) collected.push(...sitemapUrlsFrom(childSitemap.body));
            } catch {
              // Keep going: one dead child should not hide the URLs the other children list.
            }
          }
          if (collected.length > 0) sitemapUrls = collected;
        }
        files.sitemap = {
          url: sitemaps[0],
          status: sitemap.status,
          ok: sitemap.status === 200,
          notes: [`${sitemapUrls.length} URLs`],
        };
      }
    } catch (error) {
      files.robotsTxt = { url: resolveUrl(origin, '/robots.txt'), status: 0, ok: false, notes: [describeError(error)] };
    }

    try {
      const llms = await fetchText(resolveUrl(origin, '/llms.txt'), options);
      files.llmsTxt = {
        url: resolveUrl(origin, '/llms.txt'),
        status: llms.status,
        ok: llms.status === 200,
        notes: [llms.body.startsWith('# ') ? 'has a heading' : 'missing the level-one heading'],
      };
    } catch (error) {
      files.llmsTxt = { url: resolveUrl(origin, '/llms.txt'), status: 0, ok: false, notes: [describeError(error)] };
    }
  }

  return { page: snapshot, issues: checkPageSnapshot(snapshot, sitemapUrls ? { sitemapUrls } : {}), files };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Renders a report for a terminal. */
export function formatReport(check: PageCheck): string {
  const lines: string[] = [];
  const { page } = check;
  lines.push(`${page.status} ${page.url}`);
  if (page.title) lines.push(`  title: ${page.title}`);
  lines.push(`  canonical: ${page.canonical ?? '(none)'}`);
  lines.push(`  hreflang: ${Object.keys(page.alternates).length === 0 ? '(none)' : Object.keys(page.alternates).join(', ')}`);
  lines.push(`  json-ld: ${page.jsonLd.length} block(s)`);

  const fileEntries = Object.entries(check.files) as Array<[string, SiteFileReport]>;
  for (const [key, file] of fileEntries) {
    lines.push(`  ${key}: ${file.ok ? 'ok' : `failed (${file.status || 'unreachable'})`} ${file.notes.join('; ')}`);
  }

  if (check.issues.length === 0) {
    lines.push('  no issues found');
  } else {
    lines.push('', 'Issues:');
    for (const issue of check.issues) {
      lines.push(`  ${issue.severity.toUpperCase()} ${issue.code}: ${issue.message}`);
    }
  }

  return lines.join('\n');
}
