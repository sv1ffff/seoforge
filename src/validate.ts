import type { HeadResult, Issue, JsonLdNode, RouteEntry, SeoArtifacts, SiteInfo } from './types.js';
import { CHANGE_FREQS } from './types.js';
import { isAbsoluteUrl, normalizeTrailingSlash, resolveUrl, toAlternatePairs, toIsoDate } from './url.js';
import { SITEMAP_MAX_URLS, sitemapUrls } from './sitemap.js';
import { isAiCrawler } from './ai-crawlers.js';

export interface ValidationInput {
  site: SiteInfo;
  routes?: RouteEntry[];
  /** Pass the built artifacts to check them. */
  artifacts?: Partial<Pick<SeoArtifacts, 'sitemap' | 'sitemapIndex' | 'robots' | 'jsonLd' | 'llmsTxt' | 'head'>>;
  /** Or pass head tags directly. */
  head?: HeadResult;
  /** A graph object, an array of nodes, or the serialized string. */
  jsonLd?: string | JsonLdNode | JsonLdNode[] | { '@graph'?: JsonLdNode[] };
}

const HREFLANG_PATTERN = /^([a-z]{2,3})(-[A-Za-z]{4})?(-([A-Za-z]{2}|\d{3}))?$/;

function issue(code: string, severity: Issue['severity'], message: string, path?: string): Issue {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function parseJsonLd(input: NonNullable<ValidationInput['jsonLd']>): { nodes: JsonLdNode[]; error?: string } {
  if (typeof input === 'string') {
    if (!input.trim()) return { nodes: [] };
    try {
      const parsed = JSON.parse(input) as unknown;
      return parseJsonLd(parsed as NonNullable<ValidationInput['jsonLd']>);
    } catch {
      return { nodes: [], error: 'JSON-LD is not valid JSON, so search engines will ignore the whole block.' };
    }
  }
  if (Array.isArray(input)) return { nodes: input };
  const candidate = input as JsonLdNode & { '@graph'?: JsonLdNode[] };
  if (Array.isArray(candidate['@graph'])) return { nodes: candidate['@graph'] };
  return { nodes: [candidate] };
}

function countSitemapUrls(sitemap: string): number {
  return (sitemap.match(/<url>/g) ?? []).length;
}

/**
 * Checks the things that quietly cost traffic: relative canonicals, missing
 * lastmod dates, hreflang sets that do not reference themselves, repeated
 * `@id`s in the JSON-LD graph, and a sitemap past the 50,000 URL limit.
 */
export function validateSeo(input: ValidationInput): Issue[] {
  const issues: Issue[] = [];
  const { site, routes } = input;
  const head = input.head ?? input.artifacts?.head;
  const artifacts = input.artifacts;

  if (!isAbsoluteUrl(site.url)) {
    issues.push(
      issue('SITE_URL_NOT_ABSOLUTE', 'error', `site.url must be an absolute URL such as https://example.com, got "${site.url}".`, 'site.url'),
    );
  } else if (site.url.startsWith('http://')) {
    issues.push(issue('SITE_URL_INSECURE', 'warning', 'site.url uses http. Canonicals, sitemaps and hreflang should all use https.', 'site.url'));
  }

  if (!site.name.trim()) {
    issues.push(issue('SITE_NAME_MISSING', 'error', 'site.name is empty. It is used in the llms.txt heading and og:site_name.', 'site.name'));
  }

  if (routes) {
    const seen = new Map<string, number>();

    routes.forEach((route, index) => {
      const location = `routes[${index}]`;
      const resolved = resolveUrl(site.url, route.url);

      if (!isAbsoluteUrl(resolved)) {
        issues.push(issue('ROUTE_URL_INVALID', 'error', `Route "${route.url}" does not resolve to an absolute URL.`, location));
      }
      if (resolved.startsWith('http://')) {
        issues.push(issue('ROUTE_URL_INSECURE', 'warning', `Route "${route.url}" resolves to http.`, location));
      }

      const count = (seen.get(resolved) ?? 0) + 1;
      seen.set(resolved, count);
      if (count === 2) {
        issues.push(issue('DUPLICATE_ROUTE', 'warning', `Route "${resolved}" appears more than once. The sitemap keeps the first copy.`, location));
      }

      if (route.lastmod === undefined) {
        issues.push(issue('MISSING_LASTMOD', 'warning', `Route "${route.url}" has no lastmod. Dates are how crawlers decide what to re-read, and an undated sitemap is treated as one big "check everything".`, location));
      } else if (!toIsoDate(route.lastmod)) {
        issues.push(issue('INVALID_LASTMOD', 'error', `Route "${route.url}" has an unreadable lastmod: ${String(route.lastmod)}.`, location));
      }

      if (route.priority !== undefined && (route.priority < 0 || route.priority > 1)) {
        issues.push(issue('PRIORITY_OUT_OF_RANGE', 'warning', `Route "${route.url}" has priority ${route.priority}. The sitemap protocol only allows 0 to 1.`, location));
      }

      if (route.changefreq !== undefined && !CHANGE_FREQS.includes(route.changefreq)) {
        issues.push(issue('INVALID_CHANGEFREQ', 'error', `Route "${route.url}" has changefreq "${route.changefreq}", which is not one of ${CHANGE_FREQS.join(', ')}.`, location));
      }

      if (route.noindex && !route.exclude) {
        issues.push(issue('NOINDEX_IN_SITEMAP', 'warning', `Route "${route.url}" is noindex but still listed in the sitemap. Either drop it or set exclude: true.`, location));
      }

      const alternates = toAlternatePairs(route.alternates);
      if (alternates.length > 0) {
        const hasSelf = alternates.some((pair) => {
          const href = normalizeTrailingSlash(resolveUrl(site.url, pair.href), 'preserve');
          return href === resolved || href === `${resolved}/`;
        });
        if (!hasSelf) {
          issues.push(issue('HREFLANG_MISSING_SELF', 'error', `Route "${route.url}" lists hreflang alternates but none of them point at the page itself. Google drops the whole set without a self-reference.`, location));
        }
        if (!alternates.some((pair) => pair.hreflang === 'x-default')) {
          issues.push(issue('HREFLANG_MISSING_XDEFAULT', 'info', `Route "${route.url}" has no x-default alternate. Add one for visitors whose language you do not publish.`, location));
        }
        for (const pair of alternates) {
          if (pair.hreflang !== 'x-default' && !HREFLANG_PATTERN.test(pair.hreflang)) {
            issues.push(issue('HREFLANG_INVALID_CODE', 'warning', `"${pair.hreflang}" is not a valid hreflang code. Use a language tag like "en", "en-GB" or "x-default".`, location));
          }
          const href = resolveUrl(site.url, pair.href);
          if (!isAbsoluteUrl(href)) {
            issues.push(issue('HREFLANG_RELATIVE', 'error', `hreflang "${pair.hreflang}" does not resolve to an absolute URL.`, location));
          }
        }
      }
    });

    const urlCount = sitemapUrls({ siteUrl: site.url, routes }).length;
    if (urlCount > SITEMAP_MAX_URLS) {
      issues.push(issue('SITEMAP_TOO_LARGE', 'error', `${urlCount} URLs in one sitemap. The limit is ${SITEMAP_MAX_URLS} per file; buildSeo splits it into an index automatically.`));
    }
  }

  if (artifacts?.sitemap) {
    const isIndex = artifacts.sitemap.includes('<sitemapindex');
    const urlCount = isIndex ? 0 : countSitemapUrls(artifacts.sitemap);
    if (urlCount > SITEMAP_MAX_URLS) {
      issues.push(issue('SITEMAP_TOO_LARGE', 'error', `The generated sitemap holds ${urlCount} URLs. Split it into an index before shipping.`));
    }
    if (!artifacts.sitemap.startsWith('<?xml')) {
      issues.push(issue('SITEMAP_MISSING_DECLARATION', 'warning', 'The sitemap does not start with an XML declaration. Most parsers cope, but the declaration is cheap to include.'));
    }
    const relativeLoc = /<loc>(?!https?:\/\/)([^<]+)<\/loc>/.exec(artifacts.sitemap);
    if (relativeLoc) {
      issues.push(issue('SITEMAP_RELATIVE_LOC', 'error', `The sitemap contains a relative <loc>: "${relativeLoc[1]}". Every loc must be absolute.`));
    }
  }

  if (artifacts?.robots !== undefined) {
    if (!/^sitemap:/im.test(artifacts.robots)) {
      issues.push(issue('ROBOTS_MISSING_SITEMAP', 'warning', 'robots.txt has no Sitemap line, so crawlers only find the sitemap if you submit it by hand.'));
    }
    const agents = [...artifacts.robots.matchAll(/^user-agent:\s*(.+)$/gim)].map((match) =>
      match[0].replace(/^user-agent:\s*/i, '').trim(),
    );
    if (agents.length > 0 && !agents.some((agent) => isAiCrawler(agent))) {
      issues.push(issue('ROBOTS_NO_AI_GROUPS', 'info', 'robots.txt has no AI crawler groups. If you have an opinion about AI crawlers, write it down here instead of leaving it to defaults.'));
    }
    if (/^disallow:\s*\/\s*$/im.test(artifacts.robots) && !/^allow:/im.test(artifacts.robots)) {
      issues.push(issue('ROBOTS_BLOCKS_ALL', 'error', 'robots.txt disallows everything with no allow rule. Nothing will be indexed.'));
    }
  }

  if (head) {
    if (!head.canonical) {
      issues.push(issue('CANONICAL_MISSING', 'error', 'No canonical URL was generated.'));
    } else if (!isAbsoluteUrl(head.canonical)) {
      issues.push(issue('RELATIVE_CANONICAL', 'error', `Canonical "${head.canonical}" is relative. Search engines ignore relative canonicals.`, 'canonical'));
    }
    if (head.canonical.endsWith('/') && head.canonical !== `${site.url}/`) {
      issues.push(issue('CANONICAL_TRAILING_SLASH', 'info', `Canonical "${head.canonical}" ends with a slash. Make sure the page itself uses the same form.`, 'canonical'));
    }
    const titleLength = head.title.length;
    if (titleLength > 60) {
      issues.push(issue('TITLE_TOO_LONG', 'warning', `Title is ${titleLength} characters. Google usually cuts around 60.`, 'title'));
    } else if (titleLength < 15) {
      issues.push(issue('TITLE_TOO_SHORT', 'info', `Title is only ${titleLength} characters.`, 'title'));
    }
    const descriptionTag = head.tags.find((tag) => tag.name === 'description');
    const descriptionLength = descriptionTag?.content?.length ?? 0;
    if (!descriptionTag) {
      issues.push(issue('DESCRIPTION_MISSING', 'warning', 'No meta description. Search engines will invent a snippet from the page.'));
    } else if (descriptionLength > 160) {
      issues.push(issue('DESCRIPTION_TOO_LONG', 'warning', `Meta description is ${descriptionLength} characters. Around 155 is the usual cut-off.`));
    }
    if (!head.tags.some((tag) => tag.property === 'og:image')) {
      issues.push(issue('OG_IMAGE_MISSING', 'warning', 'No og:image. Shared links will show a blank card.'));
    }
    if (!head.alternates || Object.keys(head.alternates).length === 0) {
      issues.push(issue('HREFLANG_NONE', 'info', 'No hreflang alternates on this page. Fine for single-language sites.'));
    }
  }

  const jsonLd = input.jsonLd ?? artifacts?.jsonLd;
  if (jsonLd !== undefined) {
    const parsed = parseJsonLd(jsonLd);
    if (parsed.error) {
      issues.push(issue('JSONLD_INVALID_JSON', 'error', parsed.error));
    } else {
      const ids = new Map<string, number>();
      for (const node of parsed.nodes) {
        const type = node?.['@type'];
        if (!type) {
          issues.push(issue('JSONLD_MISSING_TYPE', 'error', 'A JSON-LD node has no @type, so parsers cannot do anything with it.'));
        }
        if ('@context' in node && parsed.nodes.length > 1) {
          issues.push(issue('JSONLD_REPEATED_CONTEXT', 'warning', 'A node inside the graph repeats @context. Keep one @context at the top, or use jsonLdGraph.'));
        }
        const id = typeof node?.['@id'] === 'string' ? node['@id'] : undefined;
        if (id) {
          const count = (ids.get(id) ?? 0) + 1;
          ids.set(id, count);
          if (count === 2) {
            issues.push(issue('DUPLICATE_JSONLD_ID', 'error', `@id "${id}" appears more than once. Search engines merge them unpredictably; use jsonLdGraph to merge on purpose.`, id));
          }
        }
      }
    }
  }

  if (artifacts?.llmsTxt !== undefined) {
    if (!artifacts.llmsTxt.startsWith('# ')) {
      issues.push(issue('LLMS_MISSING_TITLE', 'error', 'llms.txt must start with a level-one heading.'));
    }
    if (!artifacts.llmsTxt.includes('> ')) {
      issues.push(issue('LLMS_MISSING_SUMMARY', 'info', 'llms.txt has no summary blockquote. It is optional, but it is the first thing a reader sees.'));
    }
  }

  return issues;
}

/** True when nothing at error level was found. */
export function isClean(issues: Issue[]): boolean {
  return !issues.some((entry) => entry.severity === 'error');
}

export function formatIssues(issues: Issue[]): string {
  return issues
    .map((entry) => `${entry.severity.toUpperCase()} ${entry.code}${entry.path ? ` (${entry.path})` : ''}: ${entry.message}`)
    .join('\n');
}
