import type { AuditReport, PageAudit } from './audit/types.js';

export interface LinkSuggestion {
  from: string;
  to: string;
  /** Text to use for the link. */
  anchor: string;
  /** Words the two pages share. */
  shared: string[];
  score: number;
}

export interface SuggestOptions {
  /** Suggestions per page. Default 3. */
  limit?: number;
  /** Ignore a pair that shares fewer than this many words. Default 2. */
  minScore?: number;
}

function path(url: string): string {
  try {
    return new URL(url).pathname.replace(/\/+$/, '') || '/';
  } catch {
    return url;
  }
}

/**
 * Pages on your own site that should link to each other and do not yet. It
 * reads what the crawl already collected: the words each page is about and the
 * links it carries, so nothing extra is fetched.
 *
 * ```ts
 * const suggestions = suggestInternalLinks(report);
 * // [{ from: 'https://site/pricing', to: 'https://site/plans', anchor: 'Plans', shared: ['rate', 'month'], score: 2 }]
 * ```
 */
export function suggestInternalLinks(report: AuditReport, options: SuggestOptions = {}): LinkSuggestion[] {
  const limit = options.limit ?? 3;
  const minScore = options.minScore ?? 2;
  // A noindex page is not a place to send readers or a source worth linking
  // out of, so it is neither a suggestion nor a page that gets suggestions.
  const pages = report.pages.filter((page) => page.status < 400 && !page.noindex);
  const suggestions: LinkSuggestion[] = [];

  for (const page of pages) {
    const linked = new Set(page.linkedUrls.map(path));
    // A page reached through a redirect has two URLs: the one linked to and the
    // one it ends at. Neither of them is a page it should link to.
    const self = new Set([page.url, page.finalUrl].map(path));
    const scored = pages
      .filter((candidate) => !self.has(path(candidate.url)) && !self.has(path(candidate.finalUrl)) && !linked.has(path(candidate.url)))
      .map((candidate) => {
        const shared = page.keywords.filter((word) => candidate.keywords.includes(word));
        return { candidate, shared, score: shared.length };
      })
      .filter((entry) => entry.score >= minScore)
      .sort((a, b) => b.score - a.score || a.candidate.url.localeCompare(b.candidate.url))
      .slice(0, limit);

    for (const entry of scored) {
      suggestions.push({
        from: page.url,
        to: entry.candidate.url,
        anchor: entry.candidate.title ?? entry.candidate.h1[0] ?? entry.candidate.url,
        shared: entry.shared,
        score: entry.score,
      });
    }
  }

  return suggestions;
}

export interface Entity {
  name: string;
  /** Pages the entity appears on. */
  pages: number;
  /** How often it appears across the site. */
  mentions: number;
}

/**
 * The names a site keeps returning to, from the page titles and headings the
 * crawl read: capitalized phrases of one to three words that show up on more
 * than one page. Useful as a starting list for the Organization and sameAs
 * nodes, and for a glossary or an llms.txt summary.
 */
export function extractEntities(report: AuditReport): Entity[] {
  const counts = new Map<string, { pages: Set<string>; mentions: number }>();

  const visit = (text: string, url: string): void => {
    for (const match of text.matchAll(/\b([A-Z][a-zA-Z0-9'-]+(?:\s+[A-Z][a-zA-Z0-9'-]+){0,2})\b/g)) {
      const name = match[1]!.trim();
      if (name.length < 3) continue;
      const entry = counts.get(name) ?? { pages: new Set<string>(), mentions: 0 };
      entry.pages.add(url);
      entry.mentions += 1;
      counts.set(name, entry);
    }
  };

  for (const page of report.pages) {
    for (const text of [page.title ?? '', ...page.headings.map((heading) => heading.text)]) visit(text, page.url);
  }

  return [...counts.entries()]
    .map(([name, entry]) => ({ name, pages: entry.pages.size, mentions: entry.mentions }))
    .filter((entity) => entity.pages > 1)
    .sort((a, b) => b.pages - a.pages || b.mentions - a.mentions || a.name.localeCompare(b.name));
}

const PROFILE_HOSTS: Array<{ host: RegExp; label: string }> = [
  { host: /(^|\.)github\.com$/i, label: 'GitHub' },
  { host: /(^|\.)linkedin\.com$/i, label: 'LinkedIn' },
  { host: /(^|\.)(twitter|x)\.com$/i, label: 'X' },
  { host: /(^|\.)instagram\.com$/i, label: 'Instagram' },
  { host: /(^|\.)youtube\.com$/i, label: 'YouTube' },
  { host: /(^|\.)facebook\.com$/i, label: 'Facebook' },
  { host: /(^|\.)mastodon\.(social|online)$/i, label: 'Mastodon' },
  { host: /(^|\.)wikipedia\.org$/i, label: 'Wikipedia' },
  { host: /(^|\.)bsky\.app$/i, label: 'Bluesky' },
];

export interface ProfileLink {
  url: string;
  label: string;
}

/**
 * The profiles a page already links to, in the order they appear. It reads the
 * links on the page rather than guessing a handle, so the `sameAs` list only
 * ever contains accounts you actually published.
 *
 * ```ts
 * const profiles = findProfiles(html);
 * organization({ name, url, sameAs: profiles.map((profile) => profile.url) });
 * ```
 */
export function findProfiles(html: string): ProfileLink[] {
  const seen = new Set<string>();
  const found: ProfileLink[] = [];

  for (const match of html.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["']/gi)) {
    const url = match[1]!;
    let host: string;
    try {
      host = new URL(url).host;
    } catch {
      continue;
    }
    const known = PROFILE_HOSTS.find((entry) => entry.host.test(host));
    if (!known || seen.has(url)) continue;
    seen.add(url);
    found.push({ url, label: known.label });
  }

  return found;
}

/** A page's own score, for a list or a table. */
export function weakestPages(report: AuditReport, limit = 5): PageAudit[] {
  return [...report.pages]
    .filter((page) => page.status < 400)
    .sort((a, b) => b.issues.length - a.issues.length || a.url.localeCompare(b.url))
    .slice(0, limit);
}
