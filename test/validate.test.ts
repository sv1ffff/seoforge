import { describe, expect, it } from 'vitest';
import { formatIssues, isClean, validateSeo } from '../src/validate.js';
import { buildSeo } from '../src/build.js';
import { buildHead } from '../src/head.js';
import { routes, site } from './fixtures.js';
import { SITEMAP_MAX_URLS } from '../src/sitemap.js';

const codes = (input: Parameters<typeof validateSeo>[0]) => validateSeo(input).map((issue) => issue.code);

describe('validateSeo', () => {
  it('passes a clean site with no errors', () => {
    const issues = validateSeo({
      site,
      routes,
      head: buildHead({ site, page: { url: '/shop', title: 'Shop coffee', description: 'Bags and subscriptions.' } }),
    });
    expect(isClean(issues)).toBe(true);
  });

  it('flags a relative canonical', () => {
    const head = buildHead({ site, page: { url: '/a', title: 'A' } });
    const issues = validateSeo({ site, head: { ...head, canonical: '/a' } });
    expect(issues.map((issue) => issue.code)).toContain('RELATIVE_CANONICAL');
    expect(isClean(issues)).toBe(false);
  });

  it('flags a missing lastmod', () => {
    expect(codes({ site, routes: [{ url: '/a', title: 'A' }] })).toContain('MISSING_LASTMOD');
  });

  it('flags an unreadable lastmod', () => {
    expect(codes({ site, routes: [{ url: '/a', lastmod: 'soon' }] })).toContain('INVALID_LASTMOD');
  });

  it('flags hreflang without a self-reference', () => {
    const issues = validateSeo({
      site,
      routes: [{ url: '/pricing', lastmod: '2026-01-01', alternates: { en: '/shop', ar: '/ar/shop' } }],
    });
    const found = issues.find((issue) => issue.code === 'HREFLANG_MISSING_SELF');
    expect(found?.severity).toBe('error');
  });

  it('accepts an hreflang set that includes itself', () => {
    expect(
      codes({
        site,
        routes: [{ url: '/ar/shop', lastmod: '2026-01-01', alternates: { en: '/shop', ar: '/ar/shop' } }],
      }),
    ).not.toContain('HREFLANG_MISSING_SELF');
  });

  it('notes a missing x-default and a bad language code', () => {
    const found = codes({
      site,
      routes: [{ url: '/shop', lastmod: '2026-01-01', alternates: { english: '/shop', fr: '/fr/shop' } }],
    });
    expect(found).toContain('HREFLANG_MISSING_XDEFAULT');
    expect(found).toContain('HREFLANG_INVALID_CODE');
  });

  it('flags duplicate JSON-LD @id', () => {
    const issues = validateSeo({
      site,
      jsonLd: [
        { '@type': 'Organization', '@id': 'https://harborlane.example#organization', name: 'A' },
        { '@type': 'Organization', '@id': 'https://harborlane.example#organization', name: 'B' },
      ],
    });
    const found = issues.find((issue) => issue.code === 'DUPLICATE_JSONLD_ID');
    expect(found?.severity).toBe('error');
    expect(found?.path).toBe('https://harborlane.example#organization');
  });

  it('flags a node with no @type', () => {
    expect(codes({ site, jsonLd: [{ name: 'no type' } as never] })).toContain('JSONLD_MISSING_TYPE');
  });

  it('flags JSON that does not parse', () => {
    expect(codes({ site, jsonLd: '{ nope' })).toContain('JSONLD_INVALID_JSON');
  });

  it('flags a sitemap past the URL limit', () => {
    const many = Array.from({ length: SITEMAP_MAX_URLS + 1 }, (_, index) => ({ url: `/p/${index}` }));
    expect(codes({ site, routes: many })).toContain('SITEMAP_TOO_LARGE');
  });

  it('flags a relative loc in a sitemap string', () => {
    const sitemap = '<?xml version="1.0"?><urlset><url><loc>/a</loc></url></urlset>';
    expect(codes({ site, artifacts: { sitemap } })).toContain('SITEMAP_RELATIVE_LOC');
  });

  it('flags robots.txt without a sitemap line', () => {
    expect(codes({ site, artifacts: { robots: 'User-agent: *\nAllow: /\n' } })).toContain('ROBOTS_MISSING_SITEMAP');
  });

  it('flags robots.txt that blocks everything', () => {
    const robots = 'User-agent: *\nDisallow: /\n\nSitemap: https://harborlane.example/sitemap.xml\n';
    expect(codes({ site, artifacts: { robots } })).toContain('ROBOTS_BLOCKS_ALL');
  });

  it('warns about a noindex page that is still in the sitemap', () => {
    expect(codes({ site, routes: [{ url: '/a', lastmod: '2026-01-01', noindex: true }] })).toContain(
      'NOINDEX_IN_SITEMAP',
    );
  });

  it('flags an insecure site URL', () => {
    expect(codes({ site: { ...site, url: 'http://harborlane.example' } })).toContain('SITE_URL_INSECURE');
    expect(codes({ site: { ...site, url: 'harborlane.example' } })).toContain('SITE_URL_NOT_ABSOLUTE');
  });

  it('warns about a title that will be cut and a long description', () => {
    const head = buildHead({
      site,
      page: { url: '/a', title: 'x'.repeat(70), description: 'y'.repeat(200) },
    });
    const found = codes({ site, head });
    expect(found).toContain('TITLE_TOO_LONG');
    expect(found).toContain('DESCRIPTION_TOO_LONG');
  });

  it('warns when there is no og:image', () => {
    const { image: _image, ...bare } = site;
    expect(codes({ site: bare, head: buildHead({ site: bare, page: { url: '/a', title: 'A' } }) })).toContain(
      'OG_IMAGE_MISSING',
    );
  });

  it('formats issues for a terminal', () => {
    const text = formatIssues([
      { code: 'MISSING_LASTMOD', severity: 'warning', message: 'Route "/a" has no lastmod.', path: 'routes[0]' },
    ]);
    expect(text).toBe('WARNING MISSING_LASTMOD (routes[0]): Route "/a" has no lastmod.');
  });
});

describe('validateSeo, remaining rules', () => {
  it('flags a missing site name', () => {
    expect(codes({ site: { ...site, name: '  ' } })).toContain('SITE_NAME_MISSING');
  });

  it('flags duplicate routes and out-of-range values', () => {
    const found = codes({
      site,
      routes: [
        { url: '/a', lastmod: '2026-01-01', priority: 2, changefreq: 'hourly' },
        { url: '/a', lastmod: '2026-01-02' },
      ],
    });
    expect(found).toContain('DUPLICATE_ROUTE');
    expect(found).toContain('PRIORITY_OUT_OF_RANGE');
  });

  it('flags a changefreq that is not in the protocol', () => {
    expect(codes({ site, routes: [{ url: '/a', lastmod: '2026-01-01', changefreq: 'sometimes' as never }] })).toContain(
      'INVALID_CHANGEFREQ',
    );
  });

  it('flags an insecure route URL', () => {
    expect(codes({ site, routes: [{ url: 'http://harborlane.example/a', lastmod: '2026-01-01' }] })).toContain(
      'ROUTE_URL_INSECURE',
    );
  });

  it('flags a sitemap without an XML declaration', () => {
    const sitemap = '<urlset><url><loc>https://harborlane.example/a</loc></url></urlset>';
    expect(codes({ site, artifacts: { sitemap } })).toContain('SITEMAP_MISSING_DECLARATION');
  });

  it('notes robots.txt with no AI crawler groups', () => {
    const robots = 'User-agent: *\nAllow: /\n\nSitemap: https://harborlane.example/sitemap.xml\n';
    expect(codes({ site, artifacts: { robots } })).toContain('ROBOTS_NO_AI_GROUPS');
  });

  it('notes a canonical with a trailing slash', () => {
    const head = buildHead({ site, page: { url: '/shop/', title: 'Shop' } });
    expect(codes({ site, head })).toContain('CANONICAL_TRAILING_SLASH');
  });

  it('notes a short title, a missing description and no hreflang', () => {
    const head = buildHead({ site, page: { url: '/a', title: 'Home' } });
    const found = codes({ site, head });
    expect(found).toContain('TITLE_TOO_SHORT');
    expect(found).toContain('HREFLANG_NONE');
  });

  it('warns when there is no meta description', () => {
    const head = buildHead({ site: { ...site, description: undefined }, page: { url: '/a', title: 'A page title here' } });
    expect(codes({ site, head })).toContain('DESCRIPTION_MISSING');
  });

  it('flags a missing canonical', () => {
    const head = buildHead({ site, page: { url: '/a', title: 'A' } });
    expect(codes({ site, head: { ...head, canonical: '' } })).toContain('CANONICAL_MISSING');
  });

  it('flags repeated @context inside a graph', () => {
    const found = codes({
      site,
      jsonLd: [
        { '@type': 'Organization', '@context': 'https://schema.org', '@id': 'https://harborlane.example#org' },
        { '@type': 'WebSite', '@context': 'https://schema.org', '@id': 'https://harborlane.example#site' },
      ],
    });
    expect(found).toContain('JSONLD_REPEATED_CONTEXT');
  });

  it('flags an llms.txt without a heading', () => {
    expect(codes({ site, artifacts: { llmsTxt: 'no heading here\n' } })).toContain('LLMS_MISSING_TITLE');
  });

  it('notes an llms.txt without a summary', () => {
    expect(codes({ site, artifacts: { llmsTxt: '# Harbor Lane Coffee\n\n## Pages\n' } })).toContain(
      'LLMS_MISSING_SUMMARY',
    );
  });

  it('accepts the artifacts buildSeo produces', () => {
    const artifacts = buildSeo({
      site,
      routes: [
        { url: '/', title: 'Home', description: 'Home page.', lastmod: '2026-12-01' },
        { url: '/about', title: 'About', description: 'About page.', lastmod: '2026-12-02' },
      ],
      robots: { ai: 'deny-training' },
      page: { url: '/', title: 'Harbor Lane Coffee', description: 'Coffee roasted weekly in Portsmouth.' },
    });
    expect(artifacts.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });
});
