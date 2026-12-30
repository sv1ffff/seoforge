import type {
  AuditIssue,
  AuditOptions,
  AuditReport,
  LlmsReport,
  OriginProfile,
  PageAudit,
  RobotsReport,
  SitemapReport,
} from './types.js';
import { parseDocument, jsonLdTypes, type ParsedDocument } from './parse.js';
import { parseRobots, robotsAllows, type RobotsFile } from './robots.js';
import { evaluatePage, evaluateSite, mergeIssues, makeIssue, type SiteContext } from './rules.js';
import { describeOrigin } from './origin.js';
import { scoreAudit } from './score.js';
import { runPlugins } from '../plugins.js';

export const AUDIT_USER_AGENT = 'seoforge-audit/0.2 (+https://github.com/sv1ffff/seoforge)';
const MAX_REDIRECTS = 5;
const MAX_SITEMAP_CHILDREN = 10;
const MAX_SITEMAP_URLS = 50_000;

interface FetchResult {
  status: number;
  finalUrl: string;
  redirects: number;
  contentType: string;
  body: string;
}

function absolute(input: string): string {
  const trimmed = input.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function normalise(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  const path = parsed.pathname.replace(/\/+$/, '') || '/';
  return `${parsed.origin}${path}${parsed.search}`;
}

async function fetchResource(
  url: string,
  options: AuditOptions,
  accept: string,
): Promise<FetchResult> {
  const doFetch = options.fetch ?? globalThis.fetch;
  let current = url;
  let redirects = 0;

  for (;;) {
    const response = await doFetch(current, {
      headers: { 'user-agent': options.userAgent ?? AUDIT_USER_AGENT, accept },
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    });
    const location = response.headers.get('location');

    if (response.status >= 300 && response.status < 400 && location && redirects < MAX_REDIRECTS) {
      redirects += 1;
      current = new URL(location, current).toString();
      continue;
    }

    const contentType = response.headers.get('content-type') ?? '';
    const isText = /text\/|xml|json|javascript/i.test(contentType) || contentType === '';
    return {
      status: response.status,
      finalUrl: current,
      redirects,
      contentType,
      body: isText ? await response.text() : '',
    };
  }
}

function isHtml(result: FetchResult): boolean {
  return /text\/html|application\/xhtml/i.test(result.contentType);
}

function sitemapUrls(body: string): string[] {
  return [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) =>
    match[0].replace(/^<loc>|<\/loc>$/g, '').trim(),
  );
}

async function readRobots(
  origin: string,
  options: AuditOptions,
): Promise<{ report: RobotsReport; file?: RobotsFile }> {
  const url = `${origin}/robots.txt`;
  const result = await fetchResource(url, options, 'text/plain');
  const found = result.status === 200 && result.body.trim() !== '';
  const file = found ? parseRobots(result.body) : undefined;

  const namedAgents = file ? [...new Set(file.groups.flatMap((group) => group.agents))].filter((agent) => agent !== '*') : [];
  const blocksAll = file ? !robotsAllows(file, AUDIT_USER_AGENT, '/') : false;

  return {
    report: {
      url,
      status: result.status,
      found,
      sitemaps: file?.sitemaps ?? [],
      namedAgents,
      blocksAll,
    },
    ...(file ? { file } : {}),
  };
}

async function readSitemap(
  origin: string,
  robots: RobotsReport | undefined,
  options: AuditOptions,
): Promise<{ report: SitemapReport; urls: string[] }> {
  const candidate = robots?.sitemaps[0] ?? `${origin}/sitemap.xml`;
  const result = await fetchResource(candidate, options, 'application/xml,text/xml,*/*');
  const found = result.status === 200;
  const isIndex = result.body.includes('<sitemapindex');
  let urls = found ? sitemapUrls(result.body) : [];
  let children = 0;

  if (found && isIndex) {
    const childUrls = urls.slice(0, MAX_SITEMAP_CHILDREN);
    children = childUrls.length;
    const collected: string[] = [];
    for (const child of childUrls) {
      const childResult = await fetchResource(child, options, 'application/xml,text/xml,*/*');
      if (childResult.status === 200) collected.push(...sitemapUrls(childResult.body));
    }
    urls = collected;
  }

  return {
    report: {
      url: candidate,
      status: result.status,
      found,
      isIndex,
      children,
      urlCount: urls.length,
    },
    urls: urls.slice(0, MAX_SITEMAP_URLS),
  };
}

async function readLlms(origin: string, options: AuditOptions): Promise<LlmsReport> {
  const url = `${origin}/llms.txt`;
  const result = await fetchResource(url, options, 'text/plain');
  const found = result.status === 200 && result.body.trim() !== '';
  return {
    url,
    status: result.status,
    found,
    hasTitle: found && /^#\s+\S/m.test(result.body),
    hasSummary: found && /^>\s+\S/m.test(result.body),
    links: found ? (result.body.match(/^-\s+\[/gm) ?? []).length : 0,
  };
}

function buildPage(
  requestedUrl: string,
  depth: number,
  result: FetchResult,
  document: ParsedDocument,
  origin: OriginProfile,
): PageAudit {
  const page: PageAudit = {
    url: requestedUrl,
    finalUrl: result.finalUrl,
    status: result.status,
    depth,
    contentType: result.contentType,
    redirects: result.redirects,
    wordCount: document.wordCount,
    alternates: document.alternates,
    h1: document.h1,
    headings: document.headings,
    hasMain: document.hasMain,
    emptyLinks: document.emptyLinks,
    unlabelledInputs: document.unlabelledInputs,
    keywords: document.keywords,
    linkedUrls: document.linkedUrls,
    images: document.images,
    links: { internal: document.links.length, external: document.externalLinks.length },
    jsonLdTypes: jsonLdTypes(document.jsonLd),
    jsonLdBlocks: document.jsonLd,
    noindex: document.noindex,
    issues: [],
  };
  if (document.title) page.title = document.title;
  if (document.description) page.description = document.description;
  if (document.canonical) page.canonical = document.canonical;
  if (document.lang) page.lang = document.lang;
  if (document.viewport) page.viewport = document.viewport;
  if (document.robotsMeta) page.robotsMeta = document.robotsMeta;
  if (document.ogTitle) page.ogTitle = document.ogTitle;
  if (document.ogImage) page.ogImage = document.ogImage;
  if (document.twitterCard) page.twitterCard = document.twitterCard;
  page.issues = evaluatePage(page, origin);
  return page;
}

/**
 * Audits a site: crawls it from the seed URL, reads robots.txt, the sitemap and
 * llms.txt, scores six areas and returns every issue with a fix.
 */
export async function auditSite(input: string, options: AuditOptions = {}): Promise<AuditReport> {
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const seed = absolute(input);
  const seedUrl = new URL(seed);
  const origin = seedUrl.origin;
  // A dev server is judged on paths: its canonicals name the production domain,
  // which is the right answer there and a finding on the real site.
  const profile = describeOrigin(seedUrl);
  const maxPages = options.maxPages ?? 25;
  const concurrency = Math.max(1, options.concurrency ?? 4);
  const maxDepth = options.maxDepth ?? 3;
  const followLinks = options.followLinks ?? true;
  const siteFiles = options.siteFiles ?? true;
  const respectRobots = options.respectRobots ?? true;
  const userAgent = options.userAgent ?? AUDIT_USER_AGENT;

  let robots: { report: RobotsReport; file?: RobotsFile } | undefined;
  let sitemap: { report: SitemapReport; urls: string[] } | undefined;
  let llms: LlmsReport | undefined;

  if (siteFiles) {
    try {
      robots = await readRobots(origin, options);
    } catch {
      robots = { report: { url: `${origin}/robots.txt`, status: 0, found: false, sitemaps: [], namedAgents: [], blocksAll: false } };
    }
    try {
      sitemap = await readSitemap(origin, robots.report, options);
    } catch {
      sitemap = { report: { url: `${origin}/sitemap.xml`, status: 0, found: false, isIndex: false, children: 0, urlCount: 0 }, urls: [] };
    }
    try {
      llms = await readLlms(origin, options);
    } catch {
      llms = { url: `${origin}/llms.txt`, status: 0, found: false, hasTitle: false, hasSummary: false, links: 0 };
    }
  }

  const pages: PageAudit[] = [];
  const seen = new Set<string>();
  // Documents already recorded, keyed by the URL they ended up at. A site whose
  // root redirects to a language path would otherwise be recorded twice, and one
  // document counted twice invents a duplicate title and a missing sitemap URL.
  const recorded = new Set<string>();
  const externalReferrers = new Map<string, string>();
  const queue: Array<{ url: string; depth: number }> = [{ url: seed, depth: 0 }];
  for (const extra of options.extraUrls ?? []) queue.push({ url: new URL(extra, seed).toString(), depth: 0 });

  let blockedByRobots = 0;

  while (queue.length > 0 && pages.length < maxPages) {
    const batch = queue.splice(0, concurrency);
    const results = await Promise.all(
      batch.map(async (item) => {
        const url = normalise(item.url);
        if (seen.has(url)) return undefined;
        seen.add(url);

        const target = new URL(url);
        if (respectRobots && robots?.file && !robotsAllows(robots.file, userAgent, `${target.pathname}${target.search}`)) {
          blockedByRobots += 1;
          return undefined;
        }

        try {
          const result = await fetchResource(url, options, 'text/html,application/xhtml+xml');
          if (!isHtml(result)) return { item, url, kind: 'other' as const };
          return { item, url, kind: 'html' as const, result, document: parseDocument(result.body, result.finalUrl) };
        } catch {
          return { item, url, kind: 'error' as const };
        }
      }),
    );

    for (const entry of results) {
      if (!entry || entry.kind === 'other') continue;

      if (entry.kind === 'error') {
        // Unreachable pages still count: a link that cannot be fetched is a finding.
        pages.push({
          url: entry.url,
          finalUrl: entry.url,
          status: 0,
          depth: entry.item.depth,
          contentType: '',
          redirects: 0,
          wordCount: 0,
          alternates: {},
          h1: [],
          headings: [],
          hasMain: false,
          emptyLinks: 0,
          unlabelledInputs: 0,
          keywords: [],
          linkedUrls: [],
          images: { total: 0, missingAlt: 0 },
          links: { internal: 0, external: 0 },
          jsonLdTypes: [],
          jsonLdBlocks: [],
          noindex: false,
          issues: [
            makeIssue(
              'FETCH_FAILED',
              'crawlability',
              'error',
              'The page could not be fetched.',
              'Check that the URL is reachable. A link to a dead host costs a crawl slot and a reader.',
              [entry.url],
            ),
          ],
        });
        continue;
      }

      const { item, url, result, document } = entry;

      const identity = normalise(result.finalUrl);
      if (recorded.has(identity)) {
        seen.add(identity);
        continue;
      }
      recorded.add(identity);
      seen.add(identity);

      const built = buildPage(url, item.depth, result, document, profile);
      const extra = runPlugins(options.plugins, { page: built });
      if (extra.length > 0) built.issues = [...built.issues, ...extra];
      pages.push(built);

      if (followLinks && item.depth < maxDepth) {
        for (const link of document.links) {
          if (!seen.has(normalise(link))) queue.push({ url: link, depth: item.depth + 1 });
        }
      }

      if (options.checkExternalLinks) {
        for (const external of document.externalLinks) {
          if (!externalReferrers.has(external)) externalReferrers.set(external, url);
        }
      }
    }
  }

  const siteIssues: AuditIssue[] = [];

  if (options.checkExternalLinks) {
    const targets = [...externalReferrers.keys()].slice(0, options.maxExternalChecks ?? 10);
    const broken: string[] = [];
    for (const target of targets) {
      try {
        const result = await fetchResource(target, options, 'text/html');
        if (result.status >= 400) broken.push(target);
      } catch {
        broken.push(target);
      }
    }
    if (broken.length > 0) {
      siteIssues.push(
        makeIssue(
          'EXTERNAL_LINK_BROKEN',
          'crawlability',
          'warning',
          `${broken.length} external link(s) do not load.`,
          'Update or remove the dead outbound links. They cost trust with readers and with crawlers.',
          broken,
        ),
      );
    }
  }

  const context: SiteContext = {
    origin,
    https: seedUrl.protocol === 'https:',
    profile,
    sitemapUrls: sitemap?.urls ?? [],
    robotsFound: robots?.report.found ?? false,
    robotsHasSitemap: (robots?.report.sitemaps.length ?? 0) > 0,
    robotsBlocksAll: robots?.report.blocksAll ?? false,
    robotsBlocksAnswerBots:
      robots?.file !== undefined && !robotsAllows(robots.file, 'ChatGPT-User', '/'),
    llmsFound: llms?.found ?? false,
    llmsHasTitle: llms?.hasTitle ?? false,
    llmsHasSummary: llms?.hasSummary ?? false,
    siteFilesChecked: siteFiles,
  };

  siteIssues.push(...evaluateSite(pages, context));

  const issues = mergeIssues(siteIssues, pages);
  // A deliberate noindex is a decision, not a defect: it is worth seeing in the
  // report, but it should not cost points on a page that is not asking to rank.
  const score = scoreAudit(
    issues.filter((issue) => issue.code !== 'NOINDEX'),
    pages.length,
  );

  const report: AuditReport = {
    site: {
      url: seed,
      origin,
      host: seedUrl.host,
      https: seedUrl.protocol === 'https:',
    },
    startedAt,
    stats: {
      crawled: pages.length,
      ok: pages.filter((page) => page.status < 400).length,
      redirects: pages.filter((page) => page.redirects > 0).length,
      errors: pages.filter((page) => page.status >= 400).length,
      blockedByRobots,
      totalWords: pages.reduce((sum, page) => sum + page.wordCount, 0),
      durationMs: Date.now() - started,
    },
    pages,
    siteIssues: mergeIssues(siteIssues, []),
    issues,
    score,
  };

  if (profile.note) report.notes = [profile.note];

  if (robots) report.robots = robots.report;
  if (sitemap) report.sitemap = sitemap.report;
  if (llms) report.llms = llms;

  return report;
}
