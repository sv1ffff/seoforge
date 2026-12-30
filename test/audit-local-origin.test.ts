import { describe, expect, it } from 'vitest';
import { auditSite } from '../src/audit/index.js';
import { comparableUrl, describeOrigin, isLocalHost } from '../src/audit/origin.js';
import { auditToHtml, auditToMarkdown, formatAudit } from '../src/audit/report.js';
import { evaluatePage, evaluateSite, type SiteContext } from '../src/audit/rules.js';
import type { PageAudit } from '../src/audit/types.js';

const PROD = 'https://studyandchill.online';

function makePage(overrides: Partial<PageAudit> = {}): PageAudit {
  return {
    url: 'http://localhost:3000/',
    finalUrl: 'http://localhost:3000/',
    status: 200,
    depth: 0,
    contentType: 'text/html',
    redirects: 0,
    wordCount: 500,
    title: 'Study and Chill | Study notes that stick',
    description: 'Study notes, summaries and practice questions for the courses that need them most.',
    canonical: `${PROD}/`,
    lang: 'en',
    viewport: 'width=device-width, initial-scale=1',
    alternates: {},
    ogTitle: 'Study and Chill',
    ogImage: `${PROD}/og.png`,
    twitterCard: 'summary_large_image',
    h1: ['Study and Chill'],
    headings: [{ level: 1, text: 'Study and Chill' }, { level: 2, text: 'Notes' }],
    hasMain: true,
    emptyLinks: 0,
    unlabelledInputs: 0,
    keywords: ['study'],
    linkedUrls: [],
    images: { total: 1, missingAlt: 0 },
    links: { internal: 1, external: 0 },
    jsonLdTypes: ['Article'],
    jsonLdBlocks: [{ '@type': 'Article', '@id': `${PROD}/#article` }],
    noindex: false,
    issues: [],
    ...overrides,
  };
}

const page = (path: string) => `<!doctype html>
<html lang="en">
<head>
  <title>Study and Chill | Notes for ${path === '/' ? 'the home page' : path.slice(1)}</title>
  <meta name="description" content="Study notes, summaries and practice questions for the courses that need them most." />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta property="og:title" content="Study and Chill" />
  <meta property="og:image" content="${PROD}/og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${PROD}${path}" />
  <link rel="alternate" hreflang="en" href="${PROD}${path}" />
  <link rel="alternate" hreflang="x-default" href="${PROD}${path}" />
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","@id":"${PROD}${path}#article"}</script>
</head>
<body>
  <main>
    <h1>Study and Chill</h1>
    <p>${'Study notes written from the lecture, then cut down to what the exam asks for. '.repeat(20)}</p>
    <img src="/notes.png" alt="A page of study notes" />
    <a href="/guide">Guide</a>
  </main>
</body>
</html>`;

/** A dev server: same site, served on localhost, every absolute URL naming production. */
const localFetch: typeof fetch = async (input) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url).pathname;
  const html = { 'content-type': 'text/html; charset=utf-8' };
  if (path === '/robots.txt') {
    return new Response(`User-agent: *\nAllow: /\nSitemap: ${PROD}/sitemap.xml\n`, {
      status: 200,
      headers: { 'content-type': 'text/plain' },
    });
  }
  if (path === '/sitemap.xml') {
    return new Response(
      `<?xml version="1.0"?><urlset><url><loc>${PROD}/</loc></url><url><loc>${PROD}/guide</loc></url></urlset>`,
      { status: 200, headers: { 'content-type': 'application/xml' } },
    );
  }
  if (path === '/llms.txt') {
    return new Response('# Study and Chill\n\n> Study notes and summaries.\n', {
      status: 200,
      headers: { 'content-type': 'text/plain' },
    });
  }
  return new Response(page(path), { status: 200, headers: html });
};

describe('isLocalHost', () => {
  it('knows a host that is not the public site', () => {
    for (const host of [
      'localhost',
      'LOCALHOST',
      'app.localhost',
      '127.0.0.1',
      '127.1.2.3',
      '0.0.0.0',
      '::1',
      '[::1]',
      '10.0.0.5',
      '172.16.0.9',
      '172.31.255.1',
      '192.168.1.20',
      '169.254.1.1',
      'studio.local',
      'preview.test',
      'notes.invalid',
      'docs.example',
      'fd12:3456::1',
      'fe80::1',
    ]) {
      expect(isLocalHost(host), host).toBe(true);
    }
  });

  it('leaves a public host alone', () => {
    for (const host of ['example.com', 'www.example.com', '172.15.0.1', '172.32.0.1', '8.8.8.8', '2a00:1450:4001::1']) {
      expect(isLocalHost(host), host).toBe(false);
    }
  });
});

describe('describeOrigin', () => {
  it('relaxes a local origin and says why', () => {
    const profile = describeOrigin('http://localhost:3000');
    expect(profile.kind).toBe('local');
    expect(profile.pathOnly).toBe(true);
    expect(profile.note).toContain('localhost:3000');
    expect(profile.note).toContain('path only');
  });

  it('relaxes a plain HTTP origin without dropping the HTTP finding', () => {
    const profile = describeOrigin(new URL('http://studyandchill.online/'));
    expect(profile.kind).toBe('http');
    expect(profile.pathOnly).toBe(true);
    expect(profile.note).toContain('plain HTTP');
  });

  it('keeps a production origin strict and silent', () => {
    const profile = describeOrigin('https://studyandchill.online');
    expect(profile).toEqual({ kind: 'production', pathOnly: false });
    expect(profile.note).toBeUndefined();
  });
});

describe('comparableUrl', () => {
  it('keeps the path and the query when the origin is not judged', () => {
    expect(comparableUrl('https://studyandchill.online/guide/?q=1#top', true)).toBe('/guide?q=1');
    expect(comparableUrl('http://localhost:3000/', true)).toBe('/');
  });

  it('keeps the whole URL on a production origin', () => {
    expect(comparableUrl('https://studyandchill.online/guide/', false)).toBe('https://studyandchill.online/guide');
  });

  it('returns a value that does not parse as it came', () => {
    expect(comparableUrl('/not-absolute', true)).toBe('/not-absolute');
  });
});

describe('page rules on a dev server', () => {
  const dev = describeOrigin('http://localhost:3000');
  const codes = (overrides: Partial<PageAudit>, profile = dev) =>
    evaluatePage(makePage(overrides), profile).map((issue) => issue.code);

  it('does not call a production canonical a fault', () => {
    expect(codes({})).not.toContain('CANONICAL_ELSEWHERE');
  });

  it('still reports a canonical that names a different page', () => {
    expect(codes({ canonical: `${PROD}/somewhere-else` })).toContain('CANONICAL_ELSEWHERE');
  });

  it('does not call a production hreflang set broken', () => {
    const alternates = { en: `${PROD}/`, 'x-default': `${PROD}/` };
    expect(codes({ alternates })).not.toContain('HREFLANG_MISSING_SELF');
  });

  it('still reports an hreflang set that names a different page', () => {
    const alternates = { en: `${PROD}/other`, 'x-default': `${PROD}/other` };
    expect(codes({ alternates })).toContain('HREFLANG_MISSING_SELF');
  });

  it('reads a production JSON-LD node as describing the page', () => {
    const jsonLdBlocks = [{ '@type': 'WebPage', url: `${PROD}/` }];
    expect(codes({ jsonLdTypes: ['Organization', 'WebPage'], jsonLdBlocks })).not.toContain('JSONLD_NO_ARTICLE_TYPE');
  });

  it('is strict about the same page on a production origin', () => {
    const strict = describeOrigin(PROD);
    expect(codes({}, strict)).toContain('CANONICAL_ELSEWHERE');
    expect(codes({ alternates: { en: `${PROD}/` } }, strict)).toContain('HREFLANG_MISSING_SELF');
  });
});

describe('site rules on a dev server', () => {
  const base: SiteContext = {
    origin: 'http://localhost:3000',
    https: false,
    sitemapUrls: [`${PROD}/`, `${PROD}/guide`],
    robotsFound: true,
    robotsHasSitemap: true,
    robotsBlocksAll: false,
    robotsBlocksAnswerBots: false,
    llmsFound: true,
    llmsHasTitle: true,
    llmsHasSummary: true,
    siteFilesChecked: true,
  };
  const pages = [
    makePage(),
    makePage({ url: 'http://localhost:3000/guide', finalUrl: 'http://localhost:3000/guide', canonical: `${PROD}/guide` }),
  ];

  it('does not score the missing certificate and does not call the sitemap wrong', () => {
    const found = evaluateSite(pages, { ...base, profile: describeOrigin('http://localhost:3000') }).map((i) => i.code);
    expect(found).not.toContain('SITE_NOT_HTTPS');
    expect(found).not.toContain('SITEMAP_MISSING_URLS');
  });

  it('keeps the plain HTTP finding on a public origin', () => {
    const found = evaluateSite(pages, { ...base, profile: describeOrigin('http://studyandchill.online') }).map((i) => i.code);
    expect(found).toContain('SITE_NOT_HTTPS');
  });

  it('still reports a page that really is missing from the sitemap', () => {
    const found = evaluateSite(pages, {
      ...base,
      origin: PROD,
      https: true,
      profile: describeOrigin(PROD),
      sitemapUrls: [`${PROD}/`],
    }).map((i) => i.code);
    expect(found).toContain('SITEMAP_MISSING_URLS');
  });
});

describe('auditing a Next.js site on localhost', () => {
  it('scores the site the way it will score once deployed', async () => {
    const report = await auditSite('http://localhost:3000', { fetch: localFetch, maxPages: 5 });
    const codes = report.issues.map((issue) => issue.code);

    expect(report.site.host).toBe('localhost:3000');
    expect(codes).not.toContain('CANONICAL_ELSEWHERE');
    expect(codes).not.toContain('HREFLANG_MISSING_SELF');
    expect(codes).not.toContain('SITEMAP_MISSING_URLS');
    expect(codes).not.toContain('SITE_NOT_HTTPS');
    expect(report.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('says in the report what it could not judge as written', async () => {
    const report = await auditSite('http://localhost:3000', { fetch: localFetch, maxPages: 5 });
    expect(report.notes).toHaveLength(1);
    expect(report.notes?.[0]).toContain('localhost:3000');
    expect(formatAudit(report)).toContain('Note: localhost:3000 is a local address');
    expect(auditToMarkdown(report)).toContain('> localhost:3000 is a local address');
    expect(auditToHtml(report)).toContain('class="note"');
  });

  it('prints no note when there is nothing to say', async () => {
    const report = await auditSite('http://localhost:3000', { fetch: localFetch, maxPages: 5 });
    report.notes = [];
    expect(formatAudit(report)).not.toContain('Note:');
    expect(auditToMarkdown(report)).not.toContain('> localhost');
    expect(auditToHtml(report)).not.toContain('class="note"');
  });

  it('judges the deployed site strictly', async () => {
    const strictFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url).pathname;
      if (path === '/robots.txt') {
        return new Response(`User-agent: *\nAllow: /\nSitemap: ${PROD}/sitemap.xml\n`, { status: 200 });
      }
      if (path === '/sitemap.xml') {
        return new Response(`<?xml version="1.0"?><urlset><url><loc>https://elsewhere.example/</loc></url></urlset>`, {
          status: 200,
        });
      }
      if (path === '/llms.txt') return new Response('# Study and Chill\n\n> Notes.\n', { status: 200 });
      return new Response(
        page('/').replace(`<link rel="canonical" href="${PROD}/" />`, '<link rel="canonical" href="https://elsewhere.example/" />'),
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    };
    const report = await auditSite(PROD, { fetch: strictFetch, maxPages: 2 });
    const codes = report.issues.map((issue) => issue.code);

    expect(report.notes).toBeUndefined();
    expect(codes).toContain('CANONICAL_ELSEWHERE');
    expect(codes).toContain('SITEMAP_MISSING_URLS');
    expect(codes).toContain('HREFLANG_MISSING_SELF');
  });

  it('accepts a canonical that only upgrades the scheme on a plain HTTP site', async () => {
    const report = await auditSite('http://studyandchill.online', { fetch: localFetch, maxPages: 2 });
    const codes = report.issues.map((issue) => issue.code);
    expect(codes).not.toContain('CANONICAL_ELSEWHERE');
    expect(codes).toContain('SITE_NOT_HTTPS');
    expect(report.notes?.[0]).toContain('plain HTTP');
  });
});
