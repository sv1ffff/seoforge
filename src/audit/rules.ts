import type { IssueSeverity } from '../types.js';
import type { AuditCategory, AuditIssue, OriginProfile, PageAudit } from './types.js';
import { comparableUrl, PRODUCTION } from './origin.js';

const SEVERITY_RANK: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };

export function makeIssue(
  code: string,
  category: AuditCategory,
  severity: IssueSeverity,
  message: string,
  fix: string,
  pages: string[] = [],
): AuditIssue {
  return { code, category, severity, message, fix, pages, count: pages.length };
}

/**
 * Page-level rules. Everything here reads one crawled page and nothing else.
 *
 * `origin` says how strictly absolute URLs are judged: on a dev server a
 * canonical that names the production domain is the correct answer, not a
 * finding, so the comparison falls back to the path. The default is the strict
 * reading, which is what a real site gets.
 */
export function evaluatePage(page: PageAudit, origin: OriginProfile = PRODUCTION): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const pathOnly = origin.pathOnly;
  const add = (code: string, category: AuditCategory, severity: IssueSeverity, message: string, fix: string) => {
    issues.push(makeIssue(code, category, severity, message, fix, [page.url]));
  };

  if (page.status >= 400) {
    add(
      'HTTP_ERROR',
      'crawlability',
      'error',
      `The page answered ${page.status}.`,
      'Fix the broken link or restore the page. A 404 that is linked from your own site wastes crawl budget and loses link equity.',
    );
  }

  if (page.redirects >= 2) {
    add(
      'REDIRECT_CHAIN',
      'crawlability',
      'warning',
      `The page went through ${page.redirects} redirects before it loaded.`,
      'Point links at the final URL so each hop is one request less for every crawler.',
    );
  }

  if (page.noindex) {
    // A page that is deliberately noindex is not competing for a place in
    // results: its title, its length, its canonical and its structured data
    // cannot cost it rankings it is not asking for. Report the choice, stop.
    add(
      'NOINDEX',
      'indexability',
      'info',
      'The page carries a noindex robots directive, so it is left out of search results.',
      'Nothing to fix if that is intended. Remove noindex if the page should rank.',
    );
    return issues;
  }

  if (!page.canonical) {
    add(
      'CANONICAL_MISSING',
      'indexability',
      'error',
      'The page has no canonical link.',
      'Add <link rel="canonical" href="..."> with the absolute URL of this page, or use buildHead() which writes it for you.',
    );
  } else if (!/^https?:\/\//i.test(page.canonical)) {
    add(
      'CANONICAL_RELATIVE',
      'indexability',
      'error',
      `The canonical is relative ("${page.canonical}").`,
      'Make the canonical absolute. Search engines ignore relative canonicals.',
    );
  } else if (comparableUrl(page.canonical, pathOnly) !== comparableUrl(page.finalUrl, pathOnly)) {
    add(
      'CANONICAL_ELSEWHERE',
      'indexability',
      'warning',
      `The canonical points at ${page.canonical}, so this URL is treated as a duplicate.`,
      'Point the canonical at this page, or redirect this URL to the canonical one.',
    );
  }

  const alternates = Object.entries(page.alternates);
  if (alternates.length > 0) {
    const self = comparableUrl(page.finalUrl, pathOnly);
    const hasSelf = alternates.some(([, href]) => {
      try {
        return comparableUrl(new URL(href, page.finalUrl).toString(), pathOnly) === self;
      } catch {
        return false;
      }
    });
    if (!hasSelf) {
      add(
        'HREFLANG_MISSING_SELF',
        'indexability',
        'error',
        'The hreflang set does not include this page.',
        'Every page in a hreflang set must reference itself. Without it Google drops the whole set.',
      );
    }
    if (!alternates.some(([code]) => code === 'x-default')) {
      add(
        'HREFLANG_NO_XDEFAULT',
        'indexability',
        'info',
        'The hreflang set has no x-default.',
        'Add an x-default entry for visitors whose language you do not publish.',
      );
    }
  }

  if (!page.lang) {
    add(
      'LANG_MISSING',
      'indexability',
      'warning',
      'The <html> tag has no lang attribute.',
      'Add lang="en" (or your language) to <html>. Screen readers and translation tools rely on it.',
    );
  }

  if (!page.viewport) {
    add(
      'VIEWPORT_MISSING',
      'crawlability',
      'warning',
      'The page has no viewport meta tag.',
      'Add <meta name="viewport" content="width=device-width, initial-scale=1"> so the page renders properly on phones.',
    );
  }

  if (!page.title) {
    add(
      'TITLE_MISSING',
      'content',
      'error',
      'The page has no title.',
      'Write a unique title under 60 characters that says what the page is for.',
    );
  } else if (page.title.length > 60) {
    add(
      'TITLE_TOO_LONG',
      'content',
      'warning',
      `The title is ${page.title.length} characters, so it will be cut in results.`,
      'Trim the title to about 60 characters and put the distinguishing words first.',
    );
  } else if (page.title.length < 15) {
    add(
      'TITLE_TOO_SHORT',
      'content',
      'info',
      `The title is only ${page.title.length} characters.`,
      'Use the space: a short title usually means a missed keyword or a missed description.',
    );
  }

  if (!page.description) {
    add(
      'DESCRIPTION_MISSING',
      'content',
      'warning',
      'The page has no meta description.',
      'Write a 120 to 155 character description that answers the page title. Search engines will otherwise invent one.',
    );
  } else if (page.description.length > 160) {
    add(
      'DESCRIPTION_TOO_LONG',
      'content',
      'warning',
      `The meta description is ${page.description.length} characters and will be cut.`,
      'Shorten it to about 155 characters, keeping the useful part first.',
    );
  }

  if (page.h1.length === 0) {
    add(
      'H1_MISSING',
      'content',
      'warning',
      'The page has no h1.',
      'Add one h1 that matches what the page is about. It is the cheapest signal you have.',
    );
  } else if (page.h1.length > 1) {
    add(
      'H1_MULTIPLE',
      'content',
      'info',
      `The page has ${page.h1.length} h1 elements.`,
      'Keep one h1 and move the rest to h2. Multiple h1s are not fatal, but they blur the page topic.',
    );
  }

  if (page.images.missingAlt > 0) {
    add(
      'IMAGE_ALT_MISSING',
      'content',
      'warning',
      `${page.images.missingAlt} of ${page.images.total} images have no alt text.`,
      'Add alt text that describes the image. It is used by screen readers and by image search.',
    );
  }

  if (page.h1.length > 1) {
    add(
      'HEADING_MULTIPLE_H1',
      'content',
      'warning',
      `The page has ${page.h1.length} level-one headings.`,
      'Keep one h1 that says what the page is, and use h2 for the sections under it. Two h1s leave a machine guessing which one is the topic.',
    );
  }

  const skipped = page.headings.find((heading, index) => index > 0 && heading.level - page.headings[index - 1]!.level > 1);
  if (skipped) {
    add(
      'HEADING_SKIP',
      'content',
      'warning',
      `A heading jumps to h${skipped.level} from a lower level: "${skipped.text.slice(0, 60)}".`,
      'Step through the levels in order. Skipped levels break the outline a crawler and a screen reader read the page from.',
    );
  }

  if (page.emptyLinks > 0) {
    add(
      'LINK_EMPTY_TEXT',
      'crawlability',
      'warning',
      `${page.emptyLinks} link(s) have no text.`,
      'Give every link text, or an aria-label, that says where it goes. A crawler cannot tell an icon link from a decoration, and a screen reader reads it as "link".',
    );
  }

  if (!page.hasMain) {
    add(
      'NO_MAIN_LANDMARK',
      'content',
      'info',
      'The page has no main landmark.',
      'Wrap the content in <main>. It tells a crawler and a screen reader where the page content starts and where the navigation ends.',
    );
  }

  if (page.unlabelledInputs > 0) {
    add(
      'FORM_INPUT_NO_LABEL',
      'content',
      'info',
      `${page.unlabelledInputs} form input(s) have no label.`,
      'Give each input a <label for>, or an aria-label. Unlabelled fields are the most common accessibility failure on commerce sites.',
    );
  }

  if (page.wordCount > 0 && page.wordCount < 150) {
    add(
      'THIN_CONTENT',
      'content',
      'warning',
      `The page has about ${page.wordCount} words of visible text.`,
      'Pages with almost no text are hard to rank and hard to quote. Add the answer, the details and the context.',
    );
  }

  if (!page.ogTitle || !page.ogImage) {
    add(
      'OG_INCOMPLETE',
      'social',
      'warning',
      'Open Graph tags are incomplete.',
      'Add og:title, og:description and og:image (1200x630) so shared links render as a card instead of a bare URL.',
    );
  }

  if (!page.twitterCard) {
    add(
      'TWITTER_CARD_MISSING',
      'social',
      'info',
      'The page has no twitter:card tag.',
      'Add twitter:card, twitter:title and twitter:image. X falls back to Open Graph, but the card type decides the layout.',
    );
  }

  const jsonLdError = page.jsonLdBlocks.some(
    (block) => Boolean(block) && typeof block === 'object' && '__parseError' in (block as object),
  );
  if (jsonLdError) {
    add(
      'JSONLD_INVALID',
      'structured-data',
      'error',
      'A JSON-LD block is not valid JSON.',
      'Fix the JSON, or build the block with jsonLdGraph() and serializeJsonLd() so it cannot break.',
    );
  } else if (page.jsonLdTypes.length === 0) {
    add(
      'JSONLD_MISSING',
      'structured-data',
      'warning',
      'The page has no JSON-LD.',
      'Describe the page with schema.org: Organization and WebSite on the home page, Article on posts, Product on products.',
    );
  }

  const duplicateIds = duplicateJsonLdIds(page.jsonLdBlocks);
  if (duplicateIds.length > 0) {
    add(
      'JSONLD_DUPLICATE_ID',
      'structured-data',
      'error',
      `The JSON-LD graph repeats the @id ${duplicateIds[0]}.`,
      'Merge nodes that share an @id with jsonLdGraph() instead of shipping two descriptions of the same entity.',
    );
  }

  if (page.jsonLdTypes.length > 0 && page.wordCount >= 300 && !describesThePage(page, pathOnly)) {
    add(
      'JSONLD_NO_ARTICLE_TYPE',
      'structured-data',
      'info',
      'A long page has JSON-LD but nothing that describes the content itself.',
      'Add a node for the page itself: Article or BlogPosting for a post, Product for a product, ProfilePage with a Person for a profile, CollectionPage with an ItemList for a category, WebPage as the general case.',
    );
  }

  return issues;
}

/** The types that describe a page or what a page is about, not just the site. */
const PAGE_TYPES = new Set([
  'WebPage',
  'AboutPage',
  'ContactPage',
  'CollectionPage',
  'ProfilePage',
  'ItemPage',
  'FAQPage',
  'CheckoutPage',
  'SearchResultsPage',
  'Article',
  'BlogPosting',
  'NewsArticle',
  'TechArticle',
  'ScholarlyArticle',
  'Report',
  'Product',
  'HowTo',
  'Event',
  'Recipe',
  'Course',
  'Book',
  'VideoObject',
  'SoftwareApplication',
  'MobileApplication',
  'WebApplication',
  'ItemList',
  'Person',
  'Review',
]);

function sameUrl(a: string | undefined, b: string, pathOnly: boolean): boolean {
  if (!a) return false;
  try {
    return comparableUrl(new URL(a, b).toString(), pathOnly) === comparableUrl(b, pathOnly);
  } catch {
    return false;
  }
}

/**
 * Whether anything in the page's JSON-LD is about the page itself. A type that
 * ends in `Page` counts even when this package has never heard of it, and a node
 * whose `url`, `@id` or `mainEntityOfPage` points at this page counts, so a
 * profile page carrying a Person, or a page carrying its own WebSite node, is
 * described rather than flagged.
 */
function describesThePage(page: PageAudit, pathOnly: boolean): boolean {
  if (page.jsonLdTypes.some((type) => PAGE_TYPES.has(type) || /Page$/.test(type))) return true;

  let describes = false;
  const visit = (value: unknown): void => {
    if (describes) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== 'object') return;

    const node = value as Record<string, unknown>;
    const url = typeof node.url === 'string' ? node.url : typeof node['@id'] === 'string' ? node['@id'] : undefined;
    const about = node.mainEntityOfPage;
    const aboutUrl =
      typeof about === 'string'
        ? about
        : about && typeof about === 'object' && typeof (about as Record<string, unknown>)['@id'] === 'string'
          ? ((about as Record<string, unknown>)['@id'] as string)
          : undefined;

    if (sameUrl(url, page.finalUrl, pathOnly) || sameUrl(aboutUrl, page.finalUrl, pathOnly)) {
      describes = true;
      return;
    }

    visit(node['@graph']);
  };

  for (const block of page.jsonLdBlocks) visit(block);
  return describes;
}

/** `@id` values that appear more than once across a page's JSON-LD. */
export function duplicateJsonLdIds(blocks: unknown[]): string[] {
  const seen = new Map<string, number>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const node = value as Record<string, unknown>;
    const id = node['@id'];
    if (typeof id === 'string') seen.set(id, (seen.get(id) ?? 0) + 1);
    if (Array.isArray(node['@graph'])) visit(node['@graph']);
  };
  blocks.forEach(visit);
  return [...seen.entries()].filter(([, count]) => count > 1).map(([id]) => id);
}

export interface SiteContext {
  origin: string;
  https: boolean;
  /** How strictly absolute URLs are judged. Omitted means production. */
  profile?: OriginProfile;
  sitemapUrls: string[];
  robotsFound: boolean;
  robotsHasSitemap: boolean;
  robotsBlocksAll: boolean;
  robotsBlocksAnswerBots: boolean;
  llmsFound: boolean;
  llmsHasTitle: boolean;
  llmsHasSummary: boolean;
  siteFilesChecked: boolean;
}

/** Site-wide rules: things that only make sense once several pages are known. */
export function evaluateSite(pages: PageAudit[], context: SiteContext): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const profile = context.profile ?? PRODUCTION;
  const pathOnly = profile.pathOnly;
  const okPages = pages.filter((page) => page.status < 400);
  // A noindex page is not supposed to be in the sitemap, and it does not
  // compete for rankings, so it cannot share a title with a page that does.
  const indexable = okPages.filter((page) => !page.noindex);

  // A dev server has no certificate to serve and no visitors to scare away.
  if (!context.https && profile.kind !== 'local') {
    issues.push(
      makeIssue(
        'SITE_NOT_HTTPS',
        'crawlability',
        'error',
        'The site is served over plain HTTP.',
        'Serve it over HTTPS and redirect http to https. Browsers mark plain HTTP pages as not secure.',
      ),
    );
  }

  const broken = pages.filter((page) => page.status >= 400).map((page) => page.url);
  if (broken.length > 0) {
    issues.push(
      makeIssue(
        'BROKEN_LINKS',
        'crawlability',
        'error',
        `${broken.length} linked page(s) answer with an error.`,
        'Fix or remove the links. Crawlers spend a fixed budget, and every dead end costs a page that could have been indexed.',
        broken,
      ),
    );
  }

  if (context.siteFilesChecked) {
    if (!context.robotsFound) {
      issues.push(
        makeIssue(
          'ROBOTS_MISSING',
          'crawlability',
          'warning',
          'There is no robots.txt.',
          'Add one with buildRobots(): it declares the sitemap and says what AI crawlers may do.',
        ),
      );
    } else {
      if (!context.robotsHasSitemap) {
        issues.push(
          makeIssue(
            'ROBOTS_NO_SITEMAP',
            'crawlability',
            'warning',
            'robots.txt does not point at a sitemap.',
            'Add a Sitemap: line so crawlers find every URL in one request.',
          ),
        );
      }
      if (context.robotsBlocksAll) {
        issues.push(
          makeIssue(
            'ROBOTS_BLOCKS_ALL',
            'crawlability',
            'error',
            'robots.txt disallows everything.',
            'Remove the blanket Disallow. Nothing on the site can be indexed while it is there.',
          ),
        );
      }
      if (context.robotsBlocksAnswerBots) {
        issues.push(
          makeIssue(
            'ROBOTS_BLOCKS_ANSWER_BOTS',
            'answer-readiness',
            'warning',
            'robots.txt blocks the crawlers that fetch pages for AI answers.',
            'Keep ChatGPT-User, OAI-SearchBot, Claude-User, Perplexity-User and similar allowed. Blocking them removes you from answers without protecting anything.',
          ),
        );
      }
    }

    if (context.sitemapUrls.length === 0) {
      issues.push(
        makeIssue(
          'SITEMAP_MISSING',
          'crawlability',
          'error',
          'No usable sitemap was found.',
          'Generate one with buildSitemap() and point robots.txt at it.',
        ),
      );
    }
  }

  if (context.sitemapUrls.length > 0) {
    const listed = new Set(context.sitemapUrls.map((url) => comparableUrl(url, pathOnly)));
    const missing = indexable
      .filter((page) => !listed.has(comparableUrl(page.finalUrl, pathOnly)))
      .map((page) => page.finalUrl);
    if (missing.length > 0) {
      issues.push(
        makeIssue(
          'SITEMAP_MISSING_URLS',
          'indexability',
          'warning',
          `${missing.length} crawlable page(s) are not in the sitemap.`,
          'List every page you want indexed in the sitemap, or drop the ones you do not.',
          missing,
        ),
      );
    }
  }

  if (context.sitemapUrls.length > 0) {
    const listed = new Set(context.sitemapUrls.map((url) => comparableUrl(url, pathOnly)));
    // A sitemap that lists a page the page itself asks crawlers to drop is a
    // contradiction: the crawl is spent either way, and the two signals cancel.
    const contradictory = okPages.filter((page) => page.noindex && listed.has(comparableUrl(page.finalUrl, pathOnly)));
    if (contradictory.length > 0) {
      issues.push(
        makeIssue(
          'SITEMAP_NOINDEX',
          'indexability',
          'warning',
          `${contradictory.length} page(s) in the sitemap are marked noindex.`,
          'Pick one: remove the noindex so the page can be indexed, or take the URL out of the sitemap. Listing a page and telling crawlers to drop it wastes the crawl and the two signals cancel out.',
          contradictory.map((page) => page.finalUrl),
        ),
      );
    }
  }

  if (context.siteFilesChecked && !context.llmsFound) {
    issues.push(
      makeIssue(
        'LLMS_MISSING',
        'answer-readiness',
        'info',
        'There is no llms.txt.',
        'Add one with buildLlmsTxt(). It costs nothing and gives readers a clean index of the site.',
      ),
    );
  } else if (context.llmsFound && !context.llmsHasTitle) {
    issues.push(
      makeIssue('LLMS_NO_TITLE', 'answer-readiness', 'warning', 'llms.txt has no level-one heading.', 'Start the file with "# Your site name".'),
    );
  } else if (context.llmsFound && !context.llmsHasSummary) {
    issues.push(
      makeIssue(
        'LLMS_NO_SUMMARY',
        'answer-readiness',
        'info',
        'llms.txt has no summary blockquote.',
        'Add a "> one line about the site" blockquote under the heading.',
      ),
    );
  }

  const titleGroups = groupBy(indexable, (page) => page.title);
  const duplicateTitles = [...titleGroups.entries()].filter(([title, group]) => title && group.length > 1);
  if (duplicateTitles.length > 0) {
    issues.push(
      makeIssue(
        'DUPLICATE_TITLE',
        'content',
        'warning',
        `${duplicateTitles.length} title(s) are used on more than one page.`,
        'Give every page a unique title. Duplicate titles make pages compete with each other.',
        duplicateTitles.flatMap(([, group]) => group.map((page) => page.finalUrl)),
      ),
    );
  }

  const descriptionGroups = groupBy(indexable, (page) => page.description);
  const duplicateDescriptions = [...descriptionGroups.entries()].filter(
    ([description, group]) => description && group.length > 1,
  );
  if (duplicateDescriptions.length > 0) {
    issues.push(
      makeIssue(
        'DUPLICATE_DESCRIPTION',
        'content',
        'info',
        `${duplicateDescriptions.length} meta description(s) are reused across pages.`,
        'Write a description for each page. Reused ones read as boilerplate in results.',
        duplicateDescriptions.flatMap(([, group]) => group.map((page) => page.finalUrl)),
      ),
    );
  }

  return issues;
}

function groupBy(pages: PageAudit[], key: (page: PageAudit) => string | undefined): Map<string, PageAudit[]> {
  const groups = new Map<string, PageAudit[]>();
  for (const page of pages) {
    const value = key(page);
    if (!value) continue;
    const list = groups.get(value) ?? [];
    list.push(page);
    groups.set(value, list);
  }
  return groups;
}

/** Merges page and site issues by code, keeping the affected page list. */
export function mergeIssues(siteIssues: AuditIssue[], pages: PageAudit[]): AuditIssue[] {
  const byCode = new Map<string, AuditIssue>();

  const add = (issue: AuditIssue) => {
    const existing = byCode.get(issue.code);
    if (!existing) {
      byCode.set(issue.code, { ...issue, pages: [...issue.pages], count: issue.pages.length });
      return;
    }
    for (const page of issue.pages) {
      if (!existing.pages.includes(page)) existing.pages.push(page);
    }
    existing.count = existing.pages.length;
  };

  siteIssues.forEach(add);
  for (const page of pages) page.issues.forEach(add);

  return [...byCode.values()].sort((left, right) => {
    const severity = SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity];
    if (severity !== 0) return severity;
    return right.count - left.count || left.code.localeCompare(right.code);
  });
}
