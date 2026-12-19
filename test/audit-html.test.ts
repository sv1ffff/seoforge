import { describe, expect, it } from 'vitest';
import { auditToHtml, auditSite, formatAudit } from '../src/index.js';

const page = (overrides: Record<string, unknown> = {}) => ({
  url: 'https://shop.example/',
  finalUrl: 'https://shop.example/',
  status: 200,
  depth: 0,
  contentType: 'text/html',
  redirects: 0,
  wordCount: 320,
  title: 'Shop',
  alternates: {},
  h1: ['Shop'],
  headings: [{ level: 1, text: 'Shop' }],
  hasMain: true,
  emptyLinks: 0,
  unlabelledInputs: 0,
  keywords: ['coffee'],
  linkedUrls: [],
  images: { total: 0, missingAlt: 0 },
  links: { internal: 2, external: 0 },
  jsonLdTypes: [],
  jsonLdBlocks: [],
  noindex: false,
  issues: [],
  ...overrides,
});

const report = {
  site: { url: 'https://shop.example', origin: 'https://shop.example', host: 'shop.example', https: true },
  startedAt: '2026-12-19T10:00:00.000Z',
  stats: { crawled: 2, ok: 2, redirects: 0, errors: 0, blockedByRobots: 0, totalWords: 640, durationMs: 1200 },
  pages: [page(), page({ url: 'https://shop.example/cart', status: 500 })],
  siteIssues: [],
  issues: [
    {
      code: 'CANONICAL_MISSING',
      category: 'indexability' as const,
      severity: 'error' as const,
      message: 'The page has no canonical link <script>alert(1)</script>.',
      fix: 'Add <link rel="canonical"> with the absolute URL.',
      pages: ['https://shop.example/', 'https://shop.example/cart'],
      count: 0,
    },
  ],
  score: {
    total: 61,
    grade: 'D' as const,
    categories: { crawlability: 15, indexability: 18, 'structured-data': 6, content: 4, social: 8, 'answer-readiness': 10 },
    deductions: { crawlability: 5, indexability: 7, 'structured-data': 9, content: 16, social: 2, 'answer-readiness': 0 },
  },
  robots: { url: 'https://shop.example/robots.txt', status: 200, found: true, sitemaps: ['https://shop.example/sitemap.xml'], namedAgents: ['GPTBot'], blocksAll: false },
  sitemap: { url: 'https://shop.example/sitemap.xml', status: 200, found: true, isIndex: true, children: 2, urlCount: 40 },
  llms: { url: 'https://shop.example/llms.txt', status: 200, found: true, hasTitle: true, hasSummary: true, links: 6 },
};

describe('auditToHtml', () => {
  const html = auditToHtml(report);

  it('is a complete document', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>SEO audit of shop.example</title>');
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
    expect(html).not.toContain('<script');
  });

  it('shows the score, the grade and the areas', () => {
    expect(html).toContain('>61<');
    expect(html).toContain('>D<');
    expect(html).toContain('Indexability');
    expect(html).toContain('18/25');
    expect(html).toContain('Answer readiness');
  });

  it('lists the findings with their fix', () => {
    expect(html).toContain('CANONICAL_MISSING');
    expect(html).toContain('sev-error');
    expect(html).toContain('Add &lt;link rel=&quot;canonical&quot;&gt;');
  });

  it('escapes anything that came from the site', () => {
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('shows the site files it read', () => {
    expect(html).toContain('robots.txt: 1 sitemap(s), 1 named agent(s)');
    expect(html).toContain('40 URL(s) from 2 child file(s)');
  });

  it('lists the pages with their status and findings', () => {
    expect(html).toContain('https://shop.example/cart');
    expect(html).toContain('<td class="num">500</td>');
  });

  it('says so when there is nothing to fix', () => {
    const clean = auditToHtml({ ...report, issues: [], score: { ...report.score, total: 100, grade: 'A' } });
    expect(clean).toContain('Nothing to fix.');
    expect(clean).toContain('#1f7a3d');
  });

  it('leaves the site files section out when they were not read', () => {
    const bare = auditToHtml({ ...report, robots: undefined, sitemap: undefined, llms: undefined });
    expect(bare).not.toContain('Site files');
    expect(bare).not.toContain('robots.txt:');
  });

  it('says missing when a site file is not there', () => {
    const missing = auditToHtml({
      ...report,
      robots: { url: 'https://shop.example/robots.txt', status: 404, found: false, sitemaps: [], namedAgents: [], blocksAll: false },
      sitemap: { url: 'https://shop.example/sitemap.xml', status: 404, found: false, isIndex: false, children: 0, urlCount: 0 },
      llms: { url: 'https://shop.example/llms.txt', status: 404, found: false, hasTitle: false, hasSummary: false, links: 0 },
    });
    expect(missing).toContain('robots.txt: missing');
    expect(missing).toContain('sitemap: missing');
    expect(missing).toContain('llms.txt: missing');
  });

  it('counts one page when an issue has no count and no pages', () => {
    const siteWide = auditToHtml({
      ...report,
      issues: [{ code: 'SITE_NOT_HTTPS', category: 'crawlability', severity: 'error', message: 'Plain HTTP.', fix: 'Use HTTPS.', pages: [], count: 0 }],
    });
    expect(siteWide).toContain('SITE_NOT_HTTPS');
  });

  it('works on a report from a real crawl', async () => {
    const stub = async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
      return new Response('<html lang="en"><head><title>A page</title></head><body><h1>A</h1></body></html>', {
        headers: { 'content-type': 'text/html' },
      });
    };
    const live = await auditSite('https://shop.example/', { fetch: stub as typeof fetch, maxPages: 1, siteFiles: true });
    const output = auditToHtml(live);
    expect(output).toContain('SEO audit of shop.example');
    expect(output).toContain('TITLE_TOO_SHORT');
    expect(formatAudit(live)).toContain('SEO audit of https://shop.example/');
  });
});
