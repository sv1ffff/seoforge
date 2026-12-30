import { describe, expect, it } from 'vitest';
import { countWords, jsonLdTypes, parseDocument } from '../src/audit/parse.js';
import { groupFor, parseRobots, robotsAllows } from '../src/audit/robots.js';
import {
  duplicateJsonLdIds,
  evaluatePage,
  evaluateSite,
  makeIssue,
  mergeIssues,
  type SiteContext,
} from '../src/audit/rules.js';
import { scoreAudit } from '../src/audit/score.js';
import { auditToMarkdown, formatAudit } from '../src/audit/report.js';
import type { AuditIssue, AuditReport, PageAudit } from '../src/audit/types.js';

function makePage(overrides: Partial<PageAudit> = {}): PageAudit {
  const page: PageAudit = {
    url: 'https://a.example/',
    finalUrl: 'https://a.example/',
    status: 200,
    depth: 0,
    contentType: 'text/html',
    redirects: 0,
    wordCount: 500,
    title: 'A page title that is long enough',
    description: 'A description that is long enough to be useful and under the limit.',
    canonical: 'https://a.example/',
    lang: 'en',
    viewport: 'width=device-width, initial-scale=1',
    alternates: {},
    ogTitle: 'A page title that is long enough',
    ogImage: 'https://a.example/og.jpg',
    twitterCard: 'summary_large_image',
    h1: ['Heading'],
    headings: [{ level: 1, text: 'Heading' }, { level: 2, text: 'Section' }],
    hasMain: true,
    emptyLinks: 0,
    unlabelledInputs: 0,
    keywords: ['coffee'],
    linkedUrls: [],
    images: { total: 1, missingAlt: 0 },
    links: { internal: 2, external: 0 },
    jsonLdTypes: ['Article'],
    jsonLdBlocks: [{ '@type': 'Article', '@id': 'https://a.example#article' }],
    noindex: false,
    issues: [],
    ...overrides,
  };
  return page;
}

const codes = (page: PageAudit) => evaluatePage(page).map((issue) => issue.code);

const issue = (severity: 'error' | 'warning' | 'info', category: AuditIssue['category'], count = 1): AuditIssue =>
  makeIssue('X', category, severity, 'm', 'f', Array.from({ length: count }, (_, index) => `/p${index}`));

describe('parseRobots', () => {
  it('reads groups, rules, crawl delay and sitemaps', () => {
    const robots = parseRobots(`
      # a comment
      User-agent: *
      Disallow: /admin
      Allow: /admin/public
      Crawl-delay: 2

      User-agent: GPTBot
      User-agent: CCBot
      Disallow: /

      Sitemap: https://a.example/sitemap.xml
      Sitemap: https://a.example/news.xml
      Unknown-directive: whatever
      nonsense line
    `);

    expect(robots.groups).toHaveLength(2);
    expect(robots.groups[0]).toEqual({
      agents: ['*'],
      rules: [
        { allow: false, pattern: '/admin' },
        { allow: true, pattern: '/admin/public' },
      ],
      crawlDelay: 2,
    });
    expect(robots.groups[1]?.agents).toEqual(['GPTBot', 'CCBot']);
    expect(robots.sitemaps).toEqual(['https://a.example/sitemap.xml', 'https://a.example/news.xml']);
  });

  it('ignores rules that appear before any user agent', () => {
    const robots = parseRobots('Disallow: /x\nUser-agent: *\nDisallow: /y');
    expect(robots.groups[0]?.rules).toEqual([{ allow: false, pattern: '/y' }]);
  });

  it('ignores an empty disallow, which is how "allow everything" is written', () => {
    expect(parseRobots('User-agent: *\nDisallow:').groups[0]?.rules).toEqual([]);
  });

  it('ignores a crawl delay that is not a number', () => {
    expect(parseRobots('User-agent: *\nCrawl-delay: soon').groups[0]?.crawlDelay).toBeUndefined();
  });

  it('ignores a sitemap line with no value', () => {
    expect(parseRobots('User-agent: *\nSitemap:').sitemaps).toEqual([]);
  });

  it('does not match an empty user agent token', () => {
    const file = parseRobots('User-agent:\nDisallow: /blocked');
    expect(robotsAllows(file, 'anything', '/blocked')).toBe(true);
  });

  it('returns nothing for an empty file', () => {
    expect(parseRobots('')).toEqual({ groups: [], sitemaps: [] });
  });
});

describe('groupFor and robotsAllows', () => {
  const robots = parseRobots(`
    User-agent: *
    Disallow: /private
    Allow: /

    User-agent: seoforge-audit
    Disallow: /no-audit
  `);

  it('picks the most specific matching group', () => {
    expect(groupFor(robots, 'seoforge-audit/0.2')?.agents).toEqual(['seoforge-audit']);
    expect(groupFor(robots, 'SomeOtherBot')?.agents).toEqual(['*']);
  });

  it('returns undefined when nothing matches', () => {
    expect(groupFor(parseRobots('User-agent: GPTBot\nDisallow: /'), 'OtherBot')).toBeUndefined();
  });

  it('allows everything when there are no rules', () => {
    expect(robotsAllows(parseRobots(''), 'any', '/')).toBe(true);
    expect(robotsAllows(parseRobots('User-agent: *'), 'any', '/')).toBe(true);
  });

  it('blocks a disallowed path and allows the rest', () => {
    expect(robotsAllows(robots, 'OtherBot', '/private/page')).toBe(false);
    expect(robotsAllows(robots, 'OtherBot', '/public/page')).toBe(true);
  });

  it('lets the longer rule win', () => {
    const file = parseRobots('User-agent: *\nDisallow: /a\nAllow: /a/b');
    expect(robotsAllows(file, 'x', '/a/b/c')).toBe(true);
    expect(robotsAllows(file, 'x', '/a/c')).toBe(false);
  });

  it('gives a tie to Allow', () => {
    const file = parseRobots('User-agent: *\nDisallow: /same\nAllow: /same');
    expect(robotsAllows(file, 'x', '/same')).toBe(true);
  });

  it('handles wildcards and the end anchor', () => {
    const file = parseRobots('User-agent: *\nDisallow: /*.pdf$\nDisallow: /tmp/*');
    expect(robotsAllows(file, 'x', '/docs/file.pdf')).toBe(false);
    expect(robotsAllows(file, 'x', '/docs/file.pdf?x=1')).toBe(true);
    expect(robotsAllows(file, 'x', '/tmp/anything')).toBe(false);
  });

  it('treats a group with only allows as permissive', () => {
    const file = parseRobots('User-agent: *\nAllow: /public');
    expect(robotsAllows(file, 'x', '/anything')).toBe(true);
  });
});

describe('parseDocument', () => {
  const html = `<!doctype html>
<html lang="en-GB">
<head>
  <title>  A  page   title </title>
  <meta name="description" content="The description." />
  <meta name="robots" content="noindex, follow" />
  <meta name="viewport" content="width=device-width" />
  <meta name="twitter:card" content="summary" />
  <meta property="og:title" content="OG title" />
  <meta property="og:image" content="/og.jpg" />
  <link rel="canonical" href="https://a.example/page" />
  <link rel="alternate" hreflang="en" href="/page" />
  <link rel="stylesheet" href="/style.css" />
  <script type="application/ld+json">{"@type":"Organization","@id":"https://a.example#org"}</script>
  <script type="application/ld+json">{ broken </script>
</head>
<body>
  <h1>First heading</h1>
  <h1>Second heading</h1>
  <img src="/a.jpg" alt="Described" />
  <img src="/b.jpg" />
  <img src="/c.jpg" alt="" />
  <a href="/internal">Internal</a>
  <a href="/internal#section">Same internal</a>
  <a href="https://other.example/x">External</a>
  <a href="#top">Anchor</a>
  <a href="mailto:a@b.example">Mail</a>
  <a href="tel:+123">Phone</a>
  <a href="javascript:void(0)">Script</a>
  <a>No href</a>
  <p>Some words here for the count.</p>
</body>
</html>`;

  const doc = parseDocument(html, 'https://a.example/page');

  it('reads the head', () => {
    expect(doc.title).toBe('A page title');
    expect(doc.description).toBe('The description.');
    expect(doc.canonical).toBe('https://a.example/page');
    expect(doc.lang).toBe('en-GB');
    expect(doc.viewport).toBe('width=device-width');
    expect(doc.ogTitle).toBe('OG title');
    expect(doc.ogImage).toBe('/og.jpg');
    expect(doc.twitterCard).toBe('summary');
    expect(doc.noindex).toBe(true);
    expect(doc.robotsMeta).toContain('noindex');
  });

  it('reads hreflang alternates', () => {
    expect(doc.alternates).toEqual({ en: '/page' });
  });

  it('reads headings, images and alt text', () => {
    expect(doc.h1).toEqual(['First heading', 'Second heading']);
    expect(doc.images).toEqual({ total: 3, missingAlt: 2 });
  });

  it('collects unique internal and external links', () => {
    expect(doc.links).toEqual(['https://a.example/internal']);
    expect(doc.externalLinks).toEqual(['https://other.example/x']);
  });

  it('keeps valid JSON-LD and marks broken blocks', () => {
    expect(doc.jsonLd).toHaveLength(2);
    expect(doc.jsonLd[1]).toEqual({ __parseError: true });
  });

  it('counts words in the visible text only', () => {
    expect(doc.wordCount).toBeGreaterThan(5);
    expect(countWords('<script>var a = 1;</script><style>p{}</style><p>one two</p>')).toBe(2);
  });

  it('works on an empty document', () => {
    const empty = parseDocument('', 'https://a.example/');
    expect(empty.title).toBeUndefined();
    expect(empty.h1).toEqual([]);
    expect(empty.links).toEqual([]);
    expect(empty.wordCount).toBe(0);
  });

  it('ignores a malformed link', () => {
    const broken = parseDocument('<a href="http://[::1">x</a>', 'https://a.example/');
    expect(broken.links).toEqual([]);
  });
});

describe('parseDocument edge cases', () => {
  it('reads single-quoted, bare and valueless attributes', () => {
    const doc = parseDocument(
      "<html><meta name=description content='single quoted'><img src=/a.jpg alt><a href=/x>link</a></html>",
      'https://a.example/',
    );
    expect(doc.description).toBe('single quoted');
    expect(doc.images).toEqual({ total: 1, missingAlt: 1 });
    expect(doc.links).toEqual(['https://a.example/x']);
  });

  it('treats an html tag without lang as missing lang', () => {
    expect(parseDocument('<html><head></head></html>', 'https://a.example/').lang).toBeUndefined();
  });

  it('reads a robots meta that does not say noindex', () => {
    const doc = parseDocument('<meta name="robots" content="index, follow">', 'https://a.example/');
    expect(doc.robotsMeta).toBe('index, follow');
    expect(doc.noindex).toBe(false);
  });

  it('ignores an og:image with no content', () => {
    expect(parseDocument('<meta property="og:image">', 'https://a.example/').ogImage).toBeUndefined();
  });

  it('skips an empty heading and an empty JSON-LD block', () => {
    const doc = parseDocument(
      '<h1></h1><h1>Real</h1><script type="application/ld+json"> </script><script type="application/ld+json">{"@type":["Article",42,"Product"]}</script>',
      'https://a.example/',
    );
    expect(doc.h1).toEqual(['Real']);
    expect(doc.jsonLd).toHaveLength(1);
    expect(jsonLdTypes(doc.jsonLd)).toEqual(['Article', 'Product']);
  });
});

describe('jsonLdTypes', () => {
  it('flattens graphs, arrays and multiple blocks', () => {
    expect(
      jsonLdTypes([
        { '@type': 'Organization' },
        { '@graph': [{ '@type': 'WebSite' }, { '@type': ['Article', 'BlogPosting'] }] },
        [{ '@type': 'Product' }],
        { name: 'no type' },
        'string',
        null,
      ]),
    ).toEqual(['Organization', 'WebSite', 'Article', 'BlogPosting', 'Product']);
  });
});

describe('evaluatePage', () => {
  it('passes a clean page', () => {
    expect(evaluatePage(makePage())).toEqual([]);
  });

  it('flags a page that answers with an error', () => {
    expect(codes(makePage({ status: 404 }))).toContain('HTTP_ERROR');
  });

  it('flags a redirect chain', () => {
    expect(codes(makePage({ redirects: 2 }))).toContain('REDIRECT_CHAIN');
  });

  it('flags noindex', () => {
    expect(codes(makePage({ noindex: true }))).toContain('NOINDEX');
  });

  it('flags a missing canonical', () => {
    expect(codes(makePage({ canonical: undefined }))).toContain('CANONICAL_MISSING');
  });

  it('flags a relative canonical', () => {
    expect(codes(makePage({ canonical: '/page' }))).toContain('CANONICAL_RELATIVE');
  });

  it('flags a canonical pointing elsewhere', () => {
    expect(codes(makePage({ canonical: 'https://a.example/other' }))).toContain('CANONICAL_ELSEWHERE');
  });

  it('flags hreflang without a self reference and without x-default', () => {
    const found = codes(makePage({ alternates: { ar: '/ar/page' } }));
    expect(found).toContain('HREFLANG_MISSING_SELF');
    expect(found).toContain('HREFLANG_NO_XDEFAULT');
  });

  it('accepts an hreflang set that includes the page and an x-default', () => {
    const found = codes(makePage({ alternates: { en: '/', 'x-default': '/' } }));
    expect(found).not.toContain('HREFLANG_MISSING_SELF');
    expect(found).not.toContain('HREFLANG_NO_XDEFAULT');
  });

  it('ignores an hreflang href that cannot be parsed', () => {
    const found = codes(makePage({ alternates: { en: 'http://[::1' } }));
    expect(found).toContain('HREFLANG_MISSING_SELF');
  });

  it('flags a missing lang and viewport', () => {
    const found = codes(makePage({ lang: undefined, viewport: undefined }));
    expect(found).toContain('LANG_MISSING');
    expect(found).toContain('VIEWPORT_MISSING');
  });

  it('flags title problems', () => {
    expect(codes(makePage({ title: undefined }))).toContain('TITLE_MISSING');
    expect(codes(makePage({ title: 'x'.repeat(70) }))).toContain('TITLE_TOO_LONG');
    expect(codes(makePage({ title: 'Short' }))).toContain('TITLE_TOO_SHORT');
  });

  it('flags description problems', () => {
    expect(codes(makePage({ description: undefined }))).toContain('DESCRIPTION_MISSING');
    expect(codes(makePage({ description: 'y'.repeat(200) }))).toContain('DESCRIPTION_TOO_LONG');
  });

  it('flags heading problems', () => {
    expect(codes(makePage({ h1: [] }))).toContain('H1_MISSING');
    expect(codes(makePage({ h1: ['a', 'b'] }))).toContain('H1_MULTIPLE');
  });

  it('flags images without alt text and thin content', () => {
    const found = codes(makePage({ images: { total: 3, missingAlt: 2 }, wordCount: 40 }));
    expect(found).toContain('IMAGE_ALT_MISSING');
    expect(found).toContain('THIN_CONTENT');
  });

  it('flags incomplete social tags', () => {
    expect(codes(makePage({ ogTitle: undefined }))).toContain('OG_INCOMPLETE');
    expect(codes(makePage({ twitterCard: undefined }))).toContain('TWITTER_CARD_MISSING');
  });

  it('flags broken and missing JSON-LD', () => {
    expect(codes(makePage({ jsonLdBlocks: [{ __parseError: true }], jsonLdTypes: [] }))).toContain('JSONLD_INVALID');
    expect(codes(makePage({ jsonLdBlocks: [], jsonLdTypes: [] }))).toContain('JSONLD_MISSING');
  });

  it('flags duplicate @id values', () => {
    const found = codes(
      makePage({
        jsonLdBlocks: [
          { '@graph': [{ '@type': 'Organization', '@id': 'https://a.example#org' }, { '@type': 'Organization', '@id': 'https://a.example#org' }] },
        ],
        jsonLdTypes: ['Organization'],
      }),
    );
    expect(found).toContain('JSONLD_DUPLICATE_ID');
  });

  it('reports a noindex page once, as information, and nothing else', () => {
    const page = makePage({
      noindex: true,
      wordCount: 12,
      title: undefined,
      description: undefined,
      canonical: undefined,
      ogTitle: undefined,
      ogImage: undefined,
      twitterCard: undefined,
      h1: [],
      hasMain: false,
      jsonLdTypes: [],
      jsonLdBlocks: [],
      images: { total: 3, missingAlt: 3 },
    });
    const found = evaluatePage(page);
    expect(found.map((issue) => issue.code)).toEqual(['NOINDEX']);
    expect(found[0]?.severity).toBe('info');
  });

  it('still reports a crawl error on a noindex page', () => {
    const found = evaluatePage(makePage({ noindex: true, status: 500, redirects: 3 }));
    expect(found.map((issue) => issue.code)).toEqual(['HTTP_ERROR', 'REDIRECT_CHAIN', 'NOINDEX']);
  });

  it('notes a long page whose JSON-LD says nothing about the content', () => {
    const siteOnly = makePage({ jsonLdTypes: ['Organization'], wordCount: 900, jsonLdBlocks: [{ '@type': 'Organization' }] });
    expect(codes(siteOnly)).toContain('JSONLD_NO_ARTICLE_TYPE');
    expect(codes(makePage({ jsonLdTypes: ['Article'], wordCount: 900 }))).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('accepts every type that describes a page or its subject', () => {
    for (const type of [
      'ProfilePage',
      'Person',
      'CollectionPage',
      'ItemList',
      'SoftwareApplication',
      'WebPage',
      'AboutPage',
      'ContactPage',
      'ItemPage',
      'SearchResultsPage',
      'CheckoutPage',
      'Recipe',
      'Course',
      'Book',
      'VideoObject',
      'MobileApplication',
      'WebApplication',
      'ScholarlyArticle',
      'Report',
      'Review',
      'NewsArticle',
      'TechArticle',
      'HowTo',
      'Event',
      'Product',
      'FAQPage',
    ]) {
      const page = makePage({ jsonLdTypes: [type], wordCount: 900, jsonLdBlocks: [{ '@type': type }] });
      expect({ type, codes: codes(page) }).toEqual({ type, codes: expect.not.arrayContaining(['JSONLD_NO_ARTICLE_TYPE']) });
    }
  });

  it('accepts a page type this package has never heard of', () => {
    const page = makePage({ jsonLdTypes: ['PodcastPage'], wordCount: 900, jsonLdBlocks: [{ '@type': 'PodcastPage' }] });
    expect(codes(page)).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('accepts a node whose url points at this page', () => {
    const page = makePage({
      url: 'https://a.example/about',
      finalUrl: 'https://a.example/about',
      canonical: 'https://a.example/about',
      jsonLdTypes: ['Organization'],
      wordCount: 900,
      jsonLdBlocks: [{ '@type': 'Organization', '@id': 'https://a.example/about#org', url: 'https://a.example/about' }],
    });
    expect(codes(page)).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('accepts a node whose mainEntityOfPage points at this page', () => {
    const page = makePage({
      url: 'https://a.example/about',
      finalUrl: 'https://a.example/about',
      canonical: 'https://a.example/about',
      jsonLdTypes: ['Organization'],
      wordCount: 900,
      jsonLdBlocks: [{ '@type': 'Organization', name: 'Harbor Lane', mainEntityOfPage: { '@id': 'https://a.example/about' } }],
    });
    expect(codes(page)).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('accepts a mainEntityOfPage written as a plain string', () => {
    const page = makePage({
      url: 'https://a.example/about',
      finalUrl: 'https://a.example/about',
      canonical: 'https://a.example/about',
      jsonLdTypes: ['Organization'],
      wordCount: 900,
      jsonLdBlocks: [{ '@type': 'Organization', name: 'Harbor Lane', mainEntityOfPage: 'https://a.example/about' }],
    });
    expect(codes(page)).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('does not accept a mainEntityOfPage object with no @id', () => {
    const page = makePage({
      url: 'https://a.example/about',
      finalUrl: 'https://a.example/about',
      canonical: 'https://a.example/about',
      jsonLdTypes: ['Organization'],
      wordCount: 900,
      jsonLdBlocks: [{ '@type': 'Organization', name: 'Harbor Lane', mainEntityOfPage: { '@type': 'WebPage' } }],
    });
    expect(codes(page)).toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('accepts a page described only inside a graph', () => {
    const page = makePage({
      jsonLdTypes: ['Organization', 'WebSite'],
      wordCount: 900,
      jsonLdBlocks: [
        {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'Organization', '@id': 'https://a.example/#org', name: 'A' },
            { '@type': 'WebPage', '@id': 'https://a.example/#page', url: 'https://a.example/' },
          ],
        },
      ],
    });
    expect(codes(page)).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('still notes a graph that only describes the site', () => {
    const page = makePage({
      url: 'https://a.example/blog/post',
      finalUrl: 'https://a.example/blog/post',
      canonical: 'https://a.example/blog/post',
      jsonLdTypes: ['Organization', 'BreadcrumbList'],
      wordCount: 900,
      jsonLdBlocks: [
        {
          '@graph': [
            { '@type': 'Organization', '@id': 'https://a.example/#org', url: 'https://a.example/' },
            { '@type': 'BreadcrumbList', itemListElement: [] },
          ],
        },
      ],
    });
    expect(codes(page)).toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('does not crash when the page URL itself cannot be parsed', () => {
    const page = makePage({
      url: 'not-a-url',
      finalUrl: 'not-a-url',
      canonical: 'not-a-url',
      jsonLdTypes: ['Organization'],
      wordCount: 900,
      jsonLdBlocks: [{ '@type': 'Organization', url: 'https://a.example/' }],
    });
    expect(codes(page)).toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('survives a node with a url that is not a URL', () => {
    const page = makePage({ jsonLdTypes: ['Organization'], wordCount: 900, jsonLdBlocks: [{ '@type': 'Organization', url: 'not a url' }] });
    expect(codes(page)).toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('survives a page URL that cannot be parsed', () => {
    const found = evaluatePage(makePage({ url: 'not-a-url', finalUrl: 'not-a-url', canonical: 'https://a.example/' }));
    expect(found.map((issue) => issue.code)).toContain('CANONICAL_ELSEWHERE');
  });

  it('duplicateJsonLdIds walks nested graphs', () => {
    expect(
      duplicateJsonLdIds([{ '@id': 'a' }, { '@graph': [{ '@id': 'a' }, { '@id': 'b' }, { '@id': 'b' }] }, 'x', null, []]),
    ).toEqual(['a', 'b']);
  });
});

describe('evaluateSite', () => {
  const context: SiteContext = {
    origin: 'https://a.example',
    https: true,
    sitemapUrls: ['https://a.example/', 'https://a.example/about'],
    robotsFound: true,
    robotsHasSitemap: true,
    robotsBlocksAll: false,
    robotsBlocksAnswerBots: false,
    llmsFound: true,
    llmsHasTitle: true,
    llmsHasSummary: true,
    siteFilesChecked: true,
  };

  const page = (url: string, overrides: Partial<PageAudit> = {}) =>
    makePage({ url, finalUrl: url, canonical: url, ...overrides });

  it('finds nothing on a clean site', () => {
    expect(evaluateSite([page('https://a.example/'), page('https://a.example/about', { title: 'About us page title here', description: 'About this roastery in detail.' })], context)).toEqual([]);
  });

  it('flags plain HTTP', () => {
    expect(evaluateSite([], { ...context, https: false }).map((i) => i.code)).toContain('SITE_NOT_HTTPS');
  });

  it('flags broken linked pages', () => {
    const issues = evaluateSite([page('https://a.example/'), page('https://a.example/gone', { status: 404 })], context);
    const broken = issues.find((issue) => issue.code === 'BROKEN_LINKS');
    expect(broken?.pages).toEqual(['https://a.example/gone']);
  });

  it('flags a missing robots.txt and a missing sitemap', () => {
    const found = evaluateSite([page('https://a.example/')], {
      ...context,
      robotsFound: false,
      sitemapUrls: [],
    }).map((issue) => issue.code);
    expect(found).toContain('ROBOTS_MISSING');
    expect(found).toContain('SITEMAP_MISSING');
  });

  it('flags robots problems', () => {
    const found = evaluateSite([page('https://a.example/')], {
      ...context,
      robotsHasSitemap: false,
      robotsBlocksAll: true,
      robotsBlocksAnswerBots: true,
    }).map((issue) => issue.code);
    expect(found).toContain('ROBOTS_NO_SITEMAP');
    expect(found).toContain('ROBOTS_BLOCKS_ALL');
    expect(found).toContain('ROBOTS_BLOCKS_ANSWER_BOTS');
  });

  it('flags a sitemap that lists a page marked noindex', () => {
    const issues = evaluateSite([page('https://a.example/', { noindex: true }), page('https://a.example/about')], context);
    const found = issues.find((issue) => issue.code === 'SITEMAP_NOINDEX');
    expect(found?.pages).toEqual(['https://a.example/']);
    expect(found?.severity).toBe('warning');
  });

  it('does not flag a noindex page that is not in the sitemap', () => {
    const found = evaluateSite(
      [page('https://a.example/', { noindex: true }), page('https://a.example/about')],
      { ...context, sitemapUrls: ['https://a.example/about'] },
    ).map((issue) => issue.code);
    expect(found).not.toContain('SITEMAP_NOINDEX');
  });

  it('flags pages missing from the sitemap', () => {
    const issues = evaluateSite([page('https://a.example/'), page('https://a.example/extra')], context);
    expect(issues.find((issue) => issue.code === 'SITEMAP_MISSING_URLS')?.pages).toEqual(['https://a.example/extra']);
  });

  it('flags llms.txt problems', () => {
    expect(
      evaluateSite([page('https://a.example/')], { ...context, llmsFound: false }).map((issue) => issue.code),
    ).toContain('LLMS_MISSING');
    expect(
      evaluateSite([page('https://a.example/')], { ...context, llmsHasTitle: false }).map((issue) => issue.code),
    ).toContain('LLMS_NO_TITLE');
    expect(
      evaluateSite([page('https://a.example/')], { ...context, llmsHasSummary: false }).map((issue) => issue.code),
    ).toContain('LLMS_NO_SUMMARY');
  });

  it('skips the site file checks when they were not fetched', () => {
    const found = evaluateSite([page('https://a.example/')], {
      ...context,
      siteFilesChecked: false,
      robotsFound: false,
      llmsFound: false,
      sitemapUrls: [],
    }).map((issue) => issue.code);
    expect(found).not.toContain('ROBOTS_MISSING');
    expect(found).not.toContain('LLMS_MISSING');
  });

  it('flags duplicate titles and descriptions', () => {
    const found = evaluateSite(
      [page('https://a.example/a'), page('https://a.example/b')],
      context,
    ).map((issue) => issue.code);
    expect(found).toContain('DUPLICATE_TITLE');
    expect(found).toContain('DUPLICATE_DESCRIPTION');
  });

  it('ignores pages without a title when grouping', () => {
    const found = evaluateSite(
      [page('https://a.example/a', { title: undefined }), page('https://a.example/b', { title: undefined })],
      context,
    ).map((issue) => issue.code);
    expect(found).not.toContain('DUPLICATE_TITLE');
  });
});

describe('mergeIssues', () => {
  it('merges by code, keeps page order and sorts by severity then count', () => {
    const pages = [
      makePage({ url: 'https://a.example/a', issues: [makeIssue('X', 'content', 'warning', 'x', 'fix', ['https://a.example/a'])] }),
      makePage({ url: 'https://a.example/b', issues: [makeIssue('X', 'content', 'warning', 'x', 'fix', ['https://a.example/b'])] }),
    ];
    const siteIssues = [makeIssue('Y', 'crawlability', 'error', 'y', 'fix', [])];
    const merged = mergeIssues(siteIssues, pages);

    expect(merged.map((issue) => issue.code)).toEqual(['Y', 'X']);
    expect(merged[1]?.count).toBe(2);
    expect(merged[1]?.pages).toEqual(['https://a.example/a', 'https://a.example/b']);
  });

  it('does not add the same page twice', () => {
    const page = makePage({ issues: [makeIssue('X', 'content', 'info', 'x', 'fix', ['https://a.example/a'])] });
    const merged = mergeIssues([makeIssue('X', 'content', 'info', 'x', 'fix', ['https://a.example/a'])], [page]);
    expect(merged[0]?.count).toBe(1);
  });
});

describe('scoreAudit', () => {
  it('gives 100 and an A to a clean site', () => {
    const score = scoreAudit([], 5);
    expect(score.total).toBe(100);
    expect(score.grade).toBe('A');
    expect(score.categories.crawlability).toBe(20);
  });

  it('deducts more when an issue hits every page', () => {
    const one = scoreAudit([issue('warning', 'content', 1)], 10);
    const all = scoreAudit([issue('warning', 'content', 10)], 10);
    expect(one.categories.content).toBeGreaterThan(all.categories.content);
  });

  it('never drops a category below zero', () => {
    const many = Array.from({ length: 10 }, () => issue('error', 'social', 5));
    expect(scoreAudit(many, 5).categories.social).toBe(0);
  });

  it('grades a site in the D band', () => {
    const score = scoreAudit(
      [issue('error', 'structured-data', 1), issue('warning', 'social', 1), issue('warning', 'answer-readiness', 1)],
      1,
    );
    expect(score.total).toBeGreaterThanOrEqual(60);
    expect(score.total).toBeLessThan(70);
    expect(score.grade).toBe('D');
  });

  it('grades the bands', () => {
    expect(scoreAudit([], 1).grade).toBe('A');
    const b = scoreAudit([issue('warning', 'indexability', 1), issue('warning', 'crawlability', 1), issue('warning', 'content', 1)], 1);
    expect(['B', 'C']).toContain(b.grade);
    const f = scoreAudit(
      [
        issue('error', 'crawlability', 1),
        issue('error', 'indexability', 1),
        issue('error', 'content', 1),
        issue('error', 'structured-data', 1),
        issue('error', 'social', 1),
        issue('error', 'answer-readiness', 1),
      ],
      1,
    );
    expect(f.grade).toBe('F');
  });
});

describe('report renderers', () => {
  const page: PageAudit = makePage({
    issues: [makeIssue('CANONICAL_MISSING', 'indexability', 'error', 'No canonical.', 'Add one.', ['https://a.example/'])],
  });

  const report: AuditReport = {
    site: { url: 'https://a.example/', origin: 'https://a.example', host: 'a.example', https: true },
    startedAt: '2026-12-19T10:00:00.000Z',
    stats: { crawled: 1, ok: 1, redirects: 0, errors: 0, blockedByRobots: 0, totalWords: 500, durationMs: 1200 },
    pages: [page],
    siteIssues: [makeIssue('LLMS_MISSING', 'answer-readiness', 'info', 'No llms.txt.', 'Add one.')],
    issues: [
      makeIssue('CANONICAL_MISSING', 'indexability', 'error', 'No canonical.', 'Add one.', ['https://a.example/']),
      makeIssue('LLMS_MISSING', 'answer-readiness', 'info', 'No llms.txt.', 'Add one.'),
    ],
    score: scoreAudit([issue('error', 'indexability', 1)], 1),
    robots: { url: 'https://a.example/robots.txt', status: 200, found: true, sitemaps: [], namedAgents: [], blocksAll: false },
    sitemap: { url: 'https://a.example/sitemap.xml', status: 200, found: true, isIndex: false, children: 0, urlCount: 3 },
    llms: { url: 'https://a.example/llms.txt', status: 404, found: false, hasTitle: false, hasSummary: false, links: 0 },
  };

  it('renders a readable text report', () => {
    const text = formatAudit(report);
    expect(text).toContain('SEO audit of https://a.example/');
    expect(text).toMatch(/Score \d+\/100 \([A-F]\)/);
    expect(text).toContain('Indexability');
    expect(text).toContain('fix: Add one.');
    expect(text).toContain('pages: https://a.example/');
    expect(text).toContain('robots.txt ok');
    expect(text).toContain('sitemap 3 URLs');
    expect(text).toContain('llms.txt missing');
  });

  it('says nothing to fix when there are no issues', () => {
    const clean = { ...report, issues: [], siteIssues: [] };
    expect(formatAudit(clean)).toContain('nothing to fix');
    expect(auditToMarkdown(clean)).toContain('Nothing to fix.');
  });

  it('truncates a long page list', () => {
    const many = makeIssue('X', 'content', 'warning', 'Many pages.', 'Fix.', [
      'https://a.example/1',
      'https://a.example/2',
      'https://a.example/3',
      'https://a.example/4',
    ]);
    const text = formatAudit({ ...report, issues: [many] });
    expect(text).toContain('and 1 more');
  });

  it('renders markdown with a score table and pages', () => {
    const md = auditToMarkdown(report);
    expect(md).toContain('# SEO audit: a.example');
    expect(md).toContain('| Crawlability |');
    expect(md).toContain('### error: No canonical.');
    expect(md).toContain('| 200 | https://a.example/ | 1 | 500 |');
  });

  it('escapes pipes in a URL inside a markdown table', () => {
    const weird = { ...report, pages: [{ ...page, url: 'https://a.example/a|b' }] };
    expect(auditToMarkdown(weird)).toContain('https://a.example/a\\|b');
  });

  it('mentions extra pages when the list is capped', () => {
    const pages = Array.from({ length: 12 }, (_, index) =>
      makePage({ url: `https://a.example/${index}`, finalUrl: `https://a.example/${index}` }),
    );
    expect(formatAudit({ ...report, pages })).toContain('and 2 more pages');
  });

  it('omits the fetched section when no site files were read', () => {
    const { robots: _robots, sitemap: _sitemap, llms: _llms, ...bare } = report;
    const text = formatAudit(bare as AuditReport);
    expect(text).not.toContain('Fetched');
  });

  it('shows the points a category lost', () => {
    expect(formatAudit(report)).toContain('lost');
  });
});

describe('headings, landmarks and form labels', () => {
  const parse = (html: string) => parseDocument(html, 'https://a.example/page');

  it('collects every heading in order', () => {
    const doc = parse('<h1>One</h1><h2>Two</h2><h3>Three</h3><h2>Four</h2>');
    expect(doc.headings).toEqual([
      { level: 1, text: 'One' },
      { level: 2, text: 'Two' },
      { level: 3, text: 'Three' },
      { level: 2, text: 'Four' },
    ]);
    expect(doc.h1).toEqual(['One']);
  });

  it('sees a main landmark, by tag or by role', () => {
    expect(parse('<main>content</main>').hasMain).toBe(true);
    expect(parse('<div role="main">content</div>').hasMain).toBe(true);
    expect(parse('<div>content</div>').hasMain).toBe(false);
  });

  it('caps the internal link list so a huge page cannot bloat the report', () => {
    const html = Array.from({ length: 250 }, (_, index) => `<a href="/page-${index}">Page ${index}</a>`).join('');
    const doc = parse(html);
    expect(doc.links).toHaveLength(250);
    expect(doc.linkedUrls).toHaveLength(200);
  });

  it('counts links with nothing to read', () => {
    const doc = parse(
      '<a href="/a"></a><a href="/b"><img src="/i.png"></a><a href="/c" aria-label="Home"></a><a href="/d"><img src="/i.png" alt="Logo"></a><a href="/e">Text</a>',
    );
    expect(doc.emptyLinks).toBe(2);
  });

  it('counts inputs without a label', () => {
    const doc = parse(
      '<label for="email">Email</label><input id="email"><input type="hidden" name="x"><input type="submit" value="Go"><input aria-label="Search"><input placeholder="Name"><input title="Phone">',
    );
    // Only the placeholder input: placeholder text is not a label.
    expect(doc.unlabelledInputs).toBe(1);
  });

  it('reports the new rules on a page that trips them', () => {
    const codes = evaluatePage(
      makePage({
        h1: ['One', 'Two'],
        headings: [{ level: 1, text: 'One' }, { level: 3, text: 'Jump' }],
        hasMain: false,
        emptyLinks: 1,
        unlabelledInputs: 1,
      }),
    ).map((issue) => issue.code);
    expect(codes).toEqual(expect.arrayContaining(['HEADING_MULTIPLE_H1', 'HEADING_SKIP', 'LINK_EMPTY_TEXT', 'NO_MAIN_LANDMARK', 'FORM_INPUT_NO_LABEL']));
  });

  it('stays quiet on a page that does none of it', () => {
    const codes = evaluatePage(makePage()).map((issue) => issue.code);
    expect(codes).not.toContain('HEADING_SKIP');
    expect(codes).not.toContain('LINK_EMPTY_TEXT');
    expect(codes).not.toContain('NO_MAIN_LANDMARK');
  });

  it('does not call the first heading a skip', () => {
    const codes = evaluatePage(makePage({ headings: [{ level: 3, text: 'Starts deep' }] })).map((issue) => issue.code);
    expect(codes).not.toContain('HEADING_SKIP');
  });
});
