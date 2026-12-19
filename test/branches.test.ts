import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addTrailingSlash, normalizeTrailingSlash, resolveUrl, stripTrailingSlash, toIsoDate, toAlternatePairs } from '../src/url.js';
import { buildSitemap, buildSitemapFiles, SITEMAP_MAX_URLS } from '../src/sitemap.js';
import { buildLlmsFullTxt, buildLlmsTxt } from '../src/llms.js';
import { buildRobots, buildRobotsWithMeta } from '../src/robots.js';
import { aiCrawlerGroups } from '../src/ai-crawlers.js';
import { buildHead, renderTags } from '../src/head.js';
import { buildSeo } from '../src/build.js';
import { buildAtomFeed, buildRssFeed } from '../src/feed.js';
import { checkPage, checkPageSnapshot, parsePage } from '../src/check.js';
import { runCli } from '../src/cli.js';
import { nextJsonLdScript, nextMetadata, nextSitemapEntries } from '../src/adapters/next.js';
import { generateSeo, writeSeoFiles } from '../src/adapters/node.js';
import { seoPlugin } from '../src/adapters/vite.js';
import {
  article,
  breadcrumbList,
  clean,
  faqPage,
  jsonLdGraph,
  localBusiness,
  offer,
  organization,
  personOrOrganization,
  product,
  webSite,
} from '../src/jsonld/index.js';
import { formatIssues, validateSeo } from '../src/validate.js';
import { site } from './fixtures.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-branch-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  vi.restoreAllMocks();
});

describe('url helpers, edge inputs', () => {
  it('joins strings instead of throwing when the site URL is not absolute', () => {
    expect(resolveUrl('not-a-url', '/a')).toBe('not-a-url/a');
    expect(resolveUrl('', '/a')).toBe('/a');
  });

  it('leaves a URL without a scheme alone when normalizing the slash', () => {
    expect(normalizeTrailingSlash('/relative/path/', 'never')).toBe('/relative/path/');
  });

  it('adds and strips slashes', () => {
    expect(addTrailingSlash('https://a.example/a')).toBe('https://a.example/a/');
    expect(addTrailingSlash('https://a.example/a/')).toBe('https://a.example/a/');
    expect(stripTrailingSlash('https://a.example/a/')).toBe('https://a.example/a');
    expect(stripTrailingSlash('/')).toBe('/');
  });

  it('rejects blank dates', () => {
    expect(toIsoDate('   ')).toBeUndefined();
    expect(toIsoDate('')).toBeUndefined();
  });

  it('returns no pairs for missing alternates', () => {
    expect(toAlternatePairs(undefined)).toEqual([]);
  });
});

describe('sitemap, unusual inputs', () => {
  it('falls back to 0.5 for a priority that is not a number', () => {
    const xml = buildSitemap({ siteUrl: site.url, routes: [{ url: '/a', priority: Number.NaN }] });
    expect(xml).toContain('<priority>0.5</priority>');
  });

  it('writes image geo location and license', () => {
    const xml = buildSitemap({
      siteUrl: site.url,
      routes: [
        {
          url: '/a',
          images: [{ url: '/a.jpg', geoLocation: '43.07,-70.76', license: 'https://example.com/license' }],
        },
      ],
    });
    expect(xml).toContain('<image:geo_location>43.07,-70.76</image:geo_location>');
    expect(xml).toContain('<image:license>https://example.com/license</image:license>');
    expect(xml).not.toContain('<image:title>');
  });

  it('writes an image entry with only a URL', () => {
    const xml = buildSitemap({ siteUrl: site.url, routes: [{ url: '/a', images: [{ url: '/a.jpg' }] }] });
    expect(xml).toContain('<image:image>');
    expect(xml).toContain('<image:loc>https://harborlane.example/a.jpg</image:loc>');
  });

  it('builds a compact index when the site is huge and pretty is off', () => {
    const routes = Array.from({ length: SITEMAP_MAX_URLS + 1 }, (_, index) => ({ url: `/p/${index}` }));
    const set = buildSitemapFiles({ siteUrl: site.url, routes, pretty: false });
    expect(set.files['sitemap-index.xml']).not.toContain('\n');
    expect(set.files['sitemap-index.xml']).not.toContain('<lastmod>');
  });

  it('exposes the entry file content directly', () => {
    const set = buildSitemapFiles({ siteUrl: site.url, routes: [{ url: '/a' }] });
    expect(set.content).toBe(set.files['sitemap.xml']);
  });
});

describe('llms, sections and empty input', () => {
  it('works with no routes at all', () => {
    expect(buildLlmsTxt({ site })).toBe(`# Harbor Lane Coffee\n\n> ${site.description}\n`);
  });

  it('skips sections with no pages in both files', () => {
    const llms = { sections: [{ name: 'Empty', pages: [] }, { name: 'Docs', pages: [{ title: 'A', url: '/a' }] }] };
    const txt = buildLlmsTxt({ site, llms });
    const full = buildLlmsFullTxt({ site, llms });
    expect(txt).not.toContain('## Empty');
    expect(full).not.toContain('## Empty');
    expect(txt).toContain('## Docs');
  });

  it('omits the summary when neither the site nor the options have one', () => {
    const text = buildLlmsTxt({ site: { name: 'Bare', url: 'https://bare.example' } });
    expect(text).toBe('# Bare\n');
  });

  it('uses the details block when given', () => {
    const text = buildLlmsTxt({ site, llms: { details: '  Prices in USD.  ' } });
    expect(text).toContain('\nPrices in USD.\n');
  });
});

describe('robots, unusual groups', () => {
  it('writes an empty Disallow and a crawl delay', () => {
    const text = buildRobots({ comments: false, rules: [{ userAgent: '*', crawlDelay: 5 }] });
    expect(text).toBe('User-agent: *\nDisallow:\nCrawl-delay: 5\n');
  });

  it('writes disallow only when there is no allow list', () => {
    const text = buildRobots({ comments: false, rules: [{ userAgent: 'BadBot', disallow: ['/private'] }] });
    expect(text).toBe('User-agent: BadBot\nDisallow: /private\n');
  });

  it('skips a deny group when every named crawler is allowed', () => {
    const { groups } = aiCrawlerGroups({ GPTBot: 'allow' });
    expect(groups).toEqual([{ userAgent: ['GPTBot'], allow: ['/'] }]);
  });

  it('ignores blank crawler names in a custom map', () => {
    const { groups, unknownAgents } = aiCrawlerGroups({ '   ': 'deny', GPTBot: 'deny' });
    expect(groups).toEqual([{ userAgent: ['GPTBot'], disallow: ['/'] }]);
    expect(unknownAgents).toEqual([]);
  });

  it('accepts the wildcard in a custom map without calling it unknown', () => {
    const { unknownAgents, groups } = aiCrawlerGroups({ '*': 'deny' });
    expect(unknownAgents).toEqual([]);
    expect(groups[0]?.userAgent).toEqual(['*']);
  });

  it('writes the header comment only when a site URL is known', () => {
    expect(buildRobotsWithMeta({}).text.startsWith('User-agent:')).toBe(true);
    expect(buildRobotsWithMeta({ siteUrl: site.url }).text.startsWith('# robots.txt for')).toBe(true);
  });
});

describe('head tags, unusual inputs', () => {
  it('skips an og:locale:alternate that repeats the primary locale exactly', () => {
    const head = buildHead({
      site: { ...site, locale: 'en' },
      page: { url: '/a', title: 'A', alternates: { en: '/a', ar: '/ar/a' } },
    });
    expect(head.html).toContain('og:locale" content="en"');
    expect(head.html).not.toContain('og:locale:alternate" content="en"');
    expect(head.html).toContain('og:locale:alternate" content="ar"');
  });

  it('adds the @ to a twitter handle that has none', () => {
    const head = buildHead({ site: { ...site, twitter: 'harborlane' }, page: { url: '/a', title: 'A' } });
    expect(head.html).toContain('twitter:site" content="@harborlane"');
  });

  it('guesses the image type from the extension', () => {
    const typeFor = (url: string) => {
      const head = buildHead({
        site,
        page: { url: '/a', title: 'A', images: [{ url, width: 10, height: 10 }] },
      });
      return /og:image:type" content="([^"]+)"/.exec(head.html)?.[1];
    };
    expect(typeFor('/a.png')).toBe('image/png');
    expect(typeFor('/a.webp')).toBe('image/webp');
    expect(typeFor('/a.avif')).toBe('image/avif');
    expect(typeFor('/a.gif')).toBe('image/gif');
    expect(typeFor('/a.svg')).toBe('image/svg+xml');
    expect(typeFor('/a.jpg?v=2')).toBe('image/jpeg');
    expect(typeFor('/no-extension')).toBe('image/jpeg');
  });

  it('renders bare tags without blowing up on missing fields', () => {
    const html = renderTags([{ tag: 'title' }, { tag: 'link' }, { tag: 'meta' }]);
    expect(html).toBe('<title></title>\n<link rel="" href="" />\n<meta name="" content="" />');
  });

  it('writes no description tags when there is no description anywhere', () => {
    const head = buildHead({
      site: { name: 'Bare', url: 'https://bare.example' },
      page: { url: '/a', title: 'A page title here' },
    });
    expect(head.html).not.toContain('name="description"');
    expect(head.html).not.toContain('og:description');
    expect(head.html).not.toContain('twitter:description');
  });
});

describe('buildSeo with a bare site', () => {
  it('builds a minimal organization and website node', () => {
    const artifacts = buildSeo({ site: { name: 'Bare', url: 'https://bare.example' } });
    const graph = JSON.parse(artifacts.jsonLd) as { '@graph': Array<Record<string, unknown>> };
    expect(graph['@graph'][0]).toEqual({
      '@type': 'Organization',
      '@id': 'https://bare.example#organization',
      name: 'Bare',
      url: 'https://bare.example',
    });
    expect(graph['@graph'][1]).toEqual({
      '@type': 'WebSite',
      '@id': 'https://bare.example#website',
      name: 'Bare',
      url: 'https://bare.example',
    });
  });

  it('accepts an explicit organization and website input', () => {
    const artifacts = buildSeo({
      site,
      organization: { name: 'Custom', url: 'https://harborlane.example', type: 'OnlineStore' },
      webSite: { name: 'Custom site', url: 'https://harborlane.example', searchUrlTemplate: 'https://harborlane.example/s?q={search_term_string}' },
    });
    expect(artifacts.jsonLd).toContain('OnlineStore');
    expect(artifacts.jsonLd).toContain('SearchAction');
  });
});

describe('feeds, sparse items', () => {
  it('uses updated when there is no published date', () => {
    const xml = buildRssFeed({ site, items: [{ title: 'A', url: '/a', updated: '2026-12-03' }] });
    expect(xml).not.toContain('<pubDate>');
    expect(xml).toContain('<lastBuildDate>Thu, 03 Dec 2026 00:00:00 GMT</lastBuildDate>');
  });

  it('writes items with no description, categories, author or id', () => {
    const xml = buildRssFeed({ site, items: [{ title: 'A', url: '/a', published: '2026-12-01' }] });
    expect(xml).toContain('<guid isPermaLink="true">https://harborlane.example/a</guid>');
    expect(xml).not.toContain('<category>');
    expect(xml).not.toContain('content:encoded');
    expect(xml).not.toContain('<author>');
  });

  it('writes an atom author without email or uri', () => {
    const xml = buildAtomFeed({ site, items: [], author: { name: 'Dana' } });
    expect(xml).toContain('<author><name>Dana</name></author>');
    expect(xml).not.toContain('<email>');
    expect(xml).not.toContain('<uri>');
  });

  it('omits rights and language when none are given', () => {
    const xml = buildRssFeed({ site: { name: 'A', url: 'https://a.example' }, items: [] });
    expect(xml).not.toContain('<copyright>');
    expect(xml).not.toContain('<language>');
    expect(xml).not.toContain('<lastBuildDate>');
  });

  it('returns no items when the limit is zero', () => {
    const xml = buildRssFeed({ site, items: [{ title: 'A', url: '/a', published: '2026-12-01' }], limit: 0 });
    expect(xml).not.toContain('<item>');
  });

  it('writes atom content and categories', () => {
    const xml = buildAtomFeed({
      site,
      items: [{ title: 'A', url: '/a', content: '<p>x</p>', categories: ['coffee'], author: 'Dana', published: '2026-12-01' }],
    });
    expect(xml).toContain('<content type="html">&lt;p&gt;x&lt;/p&gt;</content>');
    expect(xml).toContain('<category term="coffee" />');
    expect(xml).toContain('<author><name>Dana</name></author>');
  });
});

describe('check, sparse pages', () => {
  it('reports a page with nothing in its head', () => {
    const snapshot = parsePage('https://a.example', 200, '<html><head></head><body></body></html>');
    const codes = checkPageSnapshot(snapshot).map((issue) => issue.code);
    expect(codes).toContain('CANONICAL_MISSING');
    expect(codes).toContain('DESCRIPTION_MISSING');
  });

  it('notes an llms.txt with no heading and a robots.txt with no sitemap', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n', { status: 200 });
      if (url.endsWith('/llms.txt')) return new Response('no heading here\n', { status: 200 });
      return new Response('<title>A</title>', { status: 200 });
    };
    const report = await checkPage('https://a.example/', { fetch: fetchStub });
    expect(report.files.sitemap).toBeUndefined();
    expect(report.files.llmsTxt?.notes).toEqual(['missing the level-one heading']);
    expect(report.files.robotsTxt?.notes).toContain('no sitemap line');
  });

  it('handles a sitemap index with no child locs', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) {
        return new Response('User-agent: *\nAllow: /\nSitemap: https://a.example/sitemap.xml\n', { status: 200 });
      }
      if (url.endsWith('/sitemap.xml')) {
        return new Response('<?xml version="1.0"?><sitemapindex></sitemapindex>', { status: 200 });
      }
      if (url.endsWith('/llms.txt')) return new Response('# A\n', { status: 200 });
      return new Response('<title>A</title>', { status: 200 });
    };
    const report = await checkPage('https://a.example/', { fetch: fetchStub });
    expect(report.files.sitemap?.notes).toEqual(['0 URLs']);
  });

  it('records a non-200 robots.txt', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) return new Response('nope', { status: 404 });
      if (url.endsWith('/llms.txt')) return new Response('nope', { status: 404 });
      return new Response('<title>A</title>', { status: 200 });
    };
    const report = await checkPage('https://a.example/', { fetch: fetchStub });
    expect(report.files.robotsTxt?.ok).toBe(false);
    expect(report.files.llmsTxt?.ok).toBe(false);
  });
});

describe('cli, other config shapes', () => {
  it('reads a config exported as "config"', async () => {
    const dir = await tempDir();
    const path = join(dir, 'c.mjs');
    await writeFile(path, `export const config = { site: { name: 'FromConfig', url: 'https://c.example' } };`, 'utf8');
    expect(await runCli(['build', '-c', path, '-o', join(dir, 'out')], { stdout: () => {}, stderr: () => {} })).toBe(0);
    expect(await readFile(join(dir, 'out', 'llms.txt'), 'utf8')).toContain('# FromConfig');
  });

  it('reads a config exported as "seo"', async () => {
    const dir = await tempDir();
    const path = join(dir, 's.mjs');
    await writeFile(path, `export const seo = { site: { name: 'FromSeo', url: 'https://s.example' } };`, 'utf8');
    expect(await runCli(['build', '-c', path, '-o', join(dir, 'out')], { stdout: () => {}, stderr: () => {} })).toBe(0);
    expect(await readFile(join(dir, 'out', 'llms.txt'), 'utf8')).toContain('# FromSeo');
  });

  it('defaults the output directory to public', async () => {
    const dir = await tempDir();
    const path = join(dir, 'd.mjs');
    await writeFile(path, `export default { site: { name: 'Default', url: 'https://d.example' } };`, 'utf8');
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    expect(await runCli(['build', '-c', path], io, { cwd: dir })).toBe(0);
    expect(await readFile(join(dir, 'public', 'robots.txt'), 'utf8')).toContain('User-agent:');
  });

  it('ignores a timeout that is not a number', async () => {
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    const code = await runCli(['check', 'https://a.example/', '--timeout', 'soon', '--no-site-files'], io, {
      fetch: async () =>
        new Response(
          '<title>A page title that is long</title><meta name="description" content="A description that is long enough to pass."><link rel="canonical" href="https://a.example/">',
          { status: 200 },
        ),
    });
    expect(code).toBe(0);
  });
});

describe('next adapter, sparse input', () => {
  const bare = { site: { name: 'Bare', url: 'https://bare.example' } };

  it('builds metadata for a site with nothing optional', () => {
    const metadata = nextMetadata(bare);
    expect(metadata.twitter?.site).toBeUndefined();
    expect(metadata.openGraph?.images).toBeUndefined();
    expect(metadata.description).toBeUndefined();
    expect(metadata.alternates?.languages).toBeUndefined();
  });

  it('builds sitemap entries with no dates, alternates or priority', () => {
    const entries = nextSitemapEntries({ ...bare, routes: [{ url: '/a' }] });
    expect(entries[0]).toEqual({ url: 'https://bare.example/a' });
  });

  it('drops an unreadable date instead of writing an invalid one', () => {
    const entries = nextSitemapEntries({ ...bare, routes: [{ url: '/a', lastmod: 'soon' }] });
    expect(entries[0]?.lastModified).toBeUndefined();
  });

  it('accepts a Date object for lastmod', () => {
    const entries = nextSitemapEntries({ ...bare, routes: [{ url: '/a', lastmod: new Date('2026-12-01T00:00:00Z') }] });
    expect(entries[0]?.lastModified?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('returns an empty script when there is no graph', () => {
    expect(nextJsonLdScript({ ...bare, organization: false, webSite: false })).toBe('');
  });

  it('accepts alternates in pair form', () => {
    const entries = nextSitemapEntries({
      ...bare,
      routes: [{ url: '/a', alternates: [{ hreflang: 'en', href: '/a' }] }],
    });
    expect(entries[0]?.alternates?.languages).toEqual({ en: 'https://bare.example/a' });
  });
});

describe('node adapter, logging and subsets', () => {
  it('logs each file when asked', async () => {
    const dir = await tempDir();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { artifacts } = await generateSeo({ ...bare(), outDir: dir });
    const written = await writeSeoFiles(artifacts, dir, { log: true });
    expect(written).toHaveLength(4);
    expect(log).toHaveBeenCalledTimes(4);
  });

  it('writes everything when no subset or log flag is given', async () => {
    const dir = await tempDir();
    const { written } = await generateSeo({ ...bare(), outDir: dir });
    expect(written).toHaveLength(4);
  });

  function bare() {
    return { site: { name: 'Bare', url: 'https://bare.example' }, routes: [] };
  }
});

describe('vite adapter, options', () => {
  it('serves in dev by default and skips an empty URL', () => {
    const middleware: Array<(req: unknown, res: unknown, next: () => void) => void> = [];
    const plugin = seoPlugin({ site: { name: 'A', url: 'https://a.example' } });
    (plugin.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' } });
    (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: never) => middleware.push(fn) } });

    let fellThrough = false;
    middleware[0]?.({}, { setHeader() {}, end() {} }, () => (fellThrough = true));
    expect(fellThrough).toBe(true);
  });

  it('registers no middleware when serve is false', () => {
    const plugin = seoPlugin({ site: { name: 'A', url: 'https://a.example' }, serve: false });
    const middleware: unknown[] = [];
    (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: never) => middleware.push(fn) } });
    expect(middleware).toHaveLength(0);
  });

  it('writes only the files it was asked for', async () => {
    const dir = await tempDir();
    const plugin = seoPlugin({
      site: { name: 'A', url: 'https://a.example', description: 'A site.' },
      outDir: 'dist',
      files: ['robots.txt'],
    });
    (plugin.configResolved as (config: unknown) => void)({ root: dir, build: { outDir: 'dist' } });
    await (plugin.closeBundle as () => Promise<void>)();

    expect(await readFile(join(dir, 'dist', 'robots.txt'), 'utf8')).toContain('User-agent:');
    await expect(readFile(join(dir, 'dist', 'sitemap.xml'), 'utf8')).rejects.toThrow();
  });

  it('serves XML with the XML content type', () => {
    const middleware: Array<(req: unknown, res: unknown, next: () => void) => void> = [];
    const plugin = seoPlugin({ site: { name: 'A', url: 'https://a.example' } });
    (plugin.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' } });
    (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: never) => middleware.push(fn) } });

    const headers: Record<string, string> = {};
    let body = '';
    middleware[0]?.(
      { url: '/sitemap.xml' },
      { setHeader: (key: string, value: string) => (headers[key] = value), end: (value: string) => (body = value) },
      () => {},
    );
    expect(headers['content-type']).toBe('application/xml; charset=utf-8');
    expect(body).toContain('<urlset');
  });
});

describe('json-ld builders, minimal input', () => {
  it('organization needs only a name and a URL', () => {
    expect(organization({ name: 'A', url: 'https://a.example' })).toEqual({
      '@type': 'Organization',
      '@id': 'https://a.example#organization',
      name: 'A',
      url: 'https://a.example',
    });
  });

  it('article needs only the required fields', () => {
    const node = article({
      headline: 'H',
      url: 'https://a.example/p',
      datePublished: '2026-01-01',
      author: { name: 'Sam' },
      publisher: { name: 'Acme', url: 'https://acme.example', logo: '/l.png' },
    });
    expect(node).not.toHaveProperty('image');
    expect(node).not.toHaveProperty('keywords');
    expect(node).not.toHaveProperty('articleSection');
    expect(node).not.toHaveProperty('inLanguage');
  });

  it('product needs only a name and a URL', () => {
    const node = product({ name: 'P', url: 'https://a.example/p' });
    expect(node).toEqual({
      '@type': 'Product',
      '@id': 'https://a.example/p#product',
      name: 'P',
      url: 'https://a.example/p',
    });
  });

  it('product accepts a brand object and multiple offers', () => {
    const node = product({
      name: 'P',
      url: 'https://a.example/p',
      brand: { name: 'Acme', url: 'https://acme.example', logo: '/l.png' },
      offers: [
        { price: 10, priceCurrency: 'USD' },
        { price: 12, priceCurrency: 'USD' },
      ],
    }) as Record<string, Record<string, unknown> | Array<unknown>>;
    expect((node.brand as Record<string, unknown>)['@type']).toBe('Organization');
    expect(node.offers as unknown[]).toHaveLength(2);
  });

  it('offer needs only a price and a currency', () => {
    expect(offer({ price: '9.99', priceCurrency: 'gbp' })).toEqual({
      '@type': 'Offer',
      price: '9.99',
      priceCurrency: 'GBP',
    });
  });

  it('offer writes a date for priceValidUntil', () => {
    const node = offer({ price: 1, priceCurrency: 'EUR', priceValidUntil: new Date('2026-12-31T00:00:00Z') });
    expect(node.priceValidUntil).toBe('2026-12-31T00:00:00.000Z');
  });

  it('breadcrumbList with no items has no @id and no empty list', () => {
    expect(breadcrumbList([])).toEqual({ '@type': 'BreadcrumbList' });
  });

  it('localBusiness needs only the required fields', () => {
    const node = localBusiness({ name: 'L', url: 'https://a.example', address: { addressLocality: 'Portsmouth' } });
    expect(node).not.toHaveProperty('telephone');
    expect(node).not.toHaveProperty('geo');
    expect(node).not.toHaveProperty('openingHoursSpecification');
    expect(node).not.toHaveProperty('image');
  });

  it('webSite needs only a name and a URL', () => {
    expect(webSite({ name: 'W', url: 'https://a.example' })).toEqual({
      '@type': 'WebSite',
      '@id': 'https://a.example#website',
      name: 'W',
      url: 'https://a.example',
    });
  });

  it('faqPage without a URL has no @id', () => {
    expect(faqPage([])).toEqual({ '@type': 'FAQPage' });
  });

  it('personOrOrganization honours an explicit Person type', () => {
    const node = personOrOrganization({ name: 'Sam', type: 'Person', url: 'https://a.example/sam' });
    expect(node['@type']).toBe('Person');
  });

  it('personOrOrganization keeps sameAs on a person', () => {
    const node = personOrOrganization({ name: 'Sam', sameAs: ['https://x.example/sam'] });
    expect(node.sameAs).toEqual(['https://x.example/sam']);
    expect(node).not.toHaveProperty('@id');
  });

  it('clean drops empty strings, nulls and empty arrays at depth', () => {
    const cleaned = clean({ a: '', b: null, c: [], d: { e: undefined, f: [1, null] }, g: 'keep' });
    expect(cleaned).toEqual({ d: { f: [1] }, g: 'keep' });
  });

  it('clean leaves dates and primitives alone', () => {
    const date = new Date('2026-01-01T00:00:00Z');
    expect(clean(date)).toBe(date);
    expect(clean('text')).toBe('text');
    expect(clean(3)).toBe(3);
  });
});

describe('jsonLdGraph merging', () => {
  it('merges array properties instead of overwriting them', () => {
    const graph = jsonLdGraph([
      { '@type': 'Organization', '@id': 'https://a.example#o', sameAs: ['https://x.example'] },
      { '@type': 'Organization', '@id': 'https://a.example#o', sameAs: ['https://y.example'] },
    ]);
    expect(graph['@graph'][0]?.sameAs).toEqual(['https://x.example', 'https://y.example']);
  });

  it('keeps a single type when both nodes agree and merges two when they differ', () => {
    const single = jsonLdGraph([
      { '@type': 'Thing', '@id': 'https://a.example#t' },
      { '@type': 'Thing', '@id': 'https://a.example#t' },
    ]);
    expect(single['@graph'][0]?.['@type']).toBe('Thing');

    const multi = jsonLdGraph([
      { '@type': ['Thing', 'CreativeWork'], '@id': 'https://a.example#t' },
      { '@type': 'Product', '@id': 'https://a.example#t' },
    ]);
    expect(multi['@graph'][0]?.['@type']).toEqual(['Thing', 'CreativeWork', 'Product']);
  });

  it('overwrites a scalar property when the later node sets it', () => {
    const graph = jsonLdGraph([
      { '@type': 'Thing', '@id': 'https://a.example#t', name: 'first' },
      { '@type': 'Thing', '@id': 'https://a.example#t', name: 'second' },
    ]);
    expect(graph['@graph'][0]?.name).toBe('second');
  });

  it('handles a node whose @type is missing', () => {
    const graph = jsonLdGraph([{ '@id': 'https://a.example#t' } as never, { '@type': 'Thing', '@id': 'https://a.example#t' }]);
    expect(graph['@graph'][0]?.['@type']).toBe('Thing');
  });
});

describe('validate, remaining paths', () => {
  it('runs with no artifacts and no JSON-LD at all', () => {
    expect(validateSeo({ site })).toEqual([]);
  });

  it('accepts a graph object as JSON-LD input', () => {
    const codes = validateSeo({
      site,
      jsonLd: { '@graph': [{ '@type': 'Organization', '@id': 'https://harborlane.example#o' }] },
    }).map((issue) => issue.code);
    expect(codes).toEqual([]);
  });

  it('flags a route that cannot resolve to an absolute URL', () => {
    const codes = validateSeo({ site: { ...site, url: 'not-a-url' }, routes: [{ url: '/a' }] }).map((i) => i.code);
    expect(codes).toContain('ROUTE_URL_INVALID');
  });

  it('flags an hreflang href that cannot resolve', () => {
    const codes = validateSeo({
      site: { ...site, url: 'not-a-url' },
      routes: [{ url: '/a', lastmod: '2026-01-01', alternates: { en: '/a' } }],
    }).map((issue) => issue.code);
    expect(codes).toContain('HREFLANG_RELATIVE');
  });

  it('counts URLs inside a sitemap string', () => {
    const urls = Array.from({ length: SITEMAP_MAX_URLS + 1 }, () => '<url><loc>https://a.example/x</loc></url>').join('');
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?><urlset>${urls}</urlset>`;
    expect(validateSeo({ site, artifacts: { sitemap } }).map((issue) => issue.code)).toContain('SITEMAP_TOO_LARGE');
  });

  it('skips the index when counting urls in a sitemap index', () => {
    const sitemap = '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://a.example/s.xml</loc></sitemap></sitemapindex>';
    expect(validateSeo({ site, artifacts: { sitemap } }).map((issue) => issue.code)).not.toContain('SITEMAP_TOO_LARGE');
  });

  it('handles a sitemap with no urls', () => {
    const sitemap = '<?xml version="1.0"?><urlset></urlset>';
    expect(validateSeo({ site, artifacts: { sitemap } }).map((issue) => issue.code)).not.toContain('SITEMAP_TOO_LARGE');
  });

  it('formats an issue that has no path', () => {
    expect(formatIssues([{ code: 'X', severity: 'info', message: 'note' }])).toBe('INFO X: note');
  });
});
