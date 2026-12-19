import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { buildHead } from '../src/head.js';
import { buildLlmsTxt } from '../src/llms.js';
import { buildRssFeed, buildAtomFeed } from '../src/feed.js';
import { buildRobots } from '../src/robots.js';
import { aiCrawlerGroups, aiPolicySummary } from '../src/ai-crawlers.js';
import { checkPage, checkPageSnapshot, decodeEntities, formatReport, parsePage } from '../src/check.js';
import { runCli } from '../src/cli.js';
import { nextMetadata, nextSitemapEntries } from '../src/adapters/next.js';
import { generateSeo } from '../src/adapters/node.js';
import { seoPlugin } from '../src/adapters/vite.js';
import {
  article,
  event,
  jsonLdGraph,
  localBusiness,
  offer,
  organization,
  product,
  softwareApplication,
  webSite,
} from '../src/jsonld/index.js';
import { validateSeo } from '../src/validate.js';
import { buildSeo } from '../src/build.js';
import { site } from './fixtures.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-branch2-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('decodeEntities, out of range code points', () => {
  it('leaves a code point above Unicode as typed', () => {
    expect(decodeEntities('&#xFFFFFF;')).toBe('&#xFFFFFF;');
    expect(decodeEntities('&#1114112;')).toBe('&#1114112;');
    expect(decodeEntities('&#x1F600;')).toBe('😀');
  });
});

describe('parsePage, partial tags', () => {
  it('ignores an og:image with no content', () => {
    const snapshot = parsePage('https://a.example', 200, '<meta property="og:image">');
    expect(snapshot.ogImage).toBeUndefined();
  });

  it('ignores an alternate with no href and keeps one with no hreflang out of the map', () => {
    const snapshot = parsePage(
      'https://a.example',
      200,
      '<link rel="alternate" hreflang="ar"><link rel="alternate" href="/x"><link rel="alternate" hreflang="en" href="/en">',
    );
    expect(snapshot.alternates).toEqual({ en: '/en' });
  });

  it('skips non-object children inside a graph', () => {
    const html =
      '<script type="application/ld+json">{"@graph":[null,{"@type":"Thing","@id":"https://a.example#t"}]}</script>';
    const snapshot = parsePage('https://a.example', 200, html);
    const codes = checkPageSnapshot(snapshot).map((issue) => issue.code);
    expect(codes).not.toContain('JSONLD_MISSING_TYPE');
  });
});

describe('formatReport, failing side files', () => {
  it('says unreachable when there is no status', () => {
    const text = formatReport({
      page: { url: 'https://a.example', status: 200, alternates: {}, jsonLd: [] },
      issues: [],
      files: { robotsTxt: { url: 'https://a.example/robots.txt', status: 0, ok: false, notes: ['connection reset'] } },
    });
    expect(text).toContain('robotsTxt: failed (unreachable) connection reset');
    expect(text).toContain('no issues found');
  });

  it('shows the status when there is one', () => {
    const text = formatReport({
      page: { url: 'https://a.example', status: 200, alternates: {}, jsonLd: [] },
      issues: [],
      files: { llmsTxt: { url: 'https://a.example/llms.txt', status: 404, ok: false, notes: ['missing'] } },
    });
    expect(text).toContain('llmsTxt: failed (404) missing');
  });
});

describe('check, sitemap index that has children', () => {
  it('reads the child sitemap', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) {
        return new Response('User-agent: *\nAllow: /\nSitemap: https://a.example/sitemap-index.xml\n', { status: 200 });
      }
      if (url.endsWith('/sitemap-index.xml')) {
        return new Response(
          '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://a.example/sitemap-1.xml</loc></sitemap></sitemapindex>',
          { status: 200 },
        );
      }
      if (url.endsWith('/sitemap-1.xml')) {
        return new Response('<?xml version="1.0"?><urlset><url><loc>https://a.example/</loc></url></urlset>', {
          status: 200,
        });
      }
      if (url.endsWith('/llms.txt')) return new Response('# A\n', { status: 200 });
      return new Response('<title>A</title><link rel="canonical" href="https://a.example/">', { status: 200 });
    };

    const report = await checkPage('https://a.example/', { fetch: fetchStub });
    expect(report.files.sitemap?.notes).toEqual(['1 URLs']);
  });
});

describe('feeds, sparse routes', () => {
  it('skips a route with no description and one with no date', () => {
    const items = [
      { url: '/a', title: 'No description', lastmod: '2026-12-01' },
      { url: '/b', title: 'No date' },
    ];
    const xml = buildRssFeed({ site, routes: items, requireDate: false });
    expect(xml).toContain('<title>No description</title>');
    expect(xml).toContain('<title>No date</title>');
  });

  it('sorts items that have no dates at all', () => {
    const xml = buildRssFeed({
      site,
      items: [
        { title: 'B', url: '/b' },
        { title: 'A', url: '/a' },
      ],
      requireDate: false,
    });
    expect(xml.match(/<item>/g)).toHaveLength(2);
  });

  it('works with neither items nor routes', () => {
    expect(buildRssFeed({ site })).toContain('<channel>');
  });

  it('writes the atom author URI when one is given', () => {
    const xml = buildAtomFeed({ site, items: [], author: { name: 'Dana', url: 'https://a.example/dana' } });
    expect(xml).toContain('<uri>https://a.example/dana</uri>');
  });

  it('prefers the feed description and language over the site ones', () => {
    const xml = buildAtomFeed({
      site: { ...site, locale: undefined, description: undefined },
      items: [],
      description: 'Feed only description',
      language: 'ar',
    });
    expect(xml).toContain('<lang>ar</lang>');
    expect(xml).toContain('<subtitle>Feed only description</subtitle>');
  });

  it('falls back to the feed date when an item has no dates', () => {
    const xml = buildAtomFeed({ site, items: [{ title: 'A', url: '/a' }], requireDate: false });
    expect(xml).toContain('<updated>1970-01-01T00:00:00.000Z</updated>');
    expect(xml).not.toContain('<published>');
  });
});

describe('robots, comments off with AI groups', () => {
  it('writes no comments at all', () => {
    const text = buildRobots({ comments: false, ai: 'deny-all', siteUrl: site.url });
    expect(text).not.toContain('#');
    expect(text).toContain('User-agent: GPTBot');
  });
});

describe('cli, config export names and empty timeout', () => {
  it('reads a config exported as seoConfig', async () => {
    const dir = await tempDir();
    const path = join(dir, 'sc.mjs');
    await writeFile(path, `export const seoConfig = { site: { name: 'FromSeoConfig', url: 'https://sc.example' } };`, 'utf8');
    expect(await runCli(['build', '-c', path, '-o', join(dir, 'out')], { stdout: () => {}, stderr: () => {} })).toBe(0);
  });

  it('treats an empty timeout as absent', async () => {
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    const code = await runCli(['check', 'https://a.example/', '--timeout', '', '--no-site-files'], io, {
      fetch: async () =>
        new Response(
          '<title>A page title that is long</title><meta name="description" content="A description that is long enough to pass."><link rel="canonical" href="https://a.example/"><meta property="og:image" content="https://a.example/o.jpg">',
          { status: 200 },
        ),
    });
    expect(code).toBe(0);
  });
});

describe('next adapter, twitter and routes', () => {
  it('adds the @ to a handle without one', () => {
    const metadata = nextMetadata({ site: { name: 'A', url: 'https://a.example', twitter: 'acme' } });
    expect(metadata.twitter?.site).toBe('@acme');
  });

  it('handles a missing routes list', () => {
    expect(nextSitemapEntries({ site: { name: 'A', url: 'https://a.example' } })).toEqual([]);
  });
});

describe('node adapter, single flags', () => {
  it('accepts files without log', async () => {
    const dir = await tempDir();
    const { written } = await generateSeo({
      site: { name: 'A', url: 'https://a.example' },
      outDir: dir,
      files: ['robots.txt'],
    });
    expect(written).toHaveLength(1);
  });

  it('accepts log without files', async () => {
    const dir = await tempDir();
    const original = console.log;
    console.log = () => {};
    try {
      const { written } = await generateSeo({ site: { name: 'A', url: 'https://a.example' }, outDir: dir, log: true });
      expect(written).toHaveLength(4);
    } finally {
      console.log = original;
    }
  });
});

describe('vite adapter, caching', () => {
  it('builds once and reuses the artifacts', async () => {
    const dir = await tempDir();
    const middleware: Array<(req: unknown, res: unknown, next: () => void) => void> = [];
    const plugin = seoPlugin({ site: { name: 'A', url: 'https://a.example' }, outDir: 'dist' });
    (plugin.configResolved as (config: unknown) => void)({ root: dir, build: { outDir: 'dist' } });
    (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: never) => middleware.push(fn) } });

    const serve = () => {
      let body = '';
      middleware[0]?.(
        { url: '/robots.txt' },
        { setHeader() {}, end: (value: string) => (body = value) },
        () => {},
      );
      return body;
    };

    expect(serve()).toContain('User-agent:');
    expect(serve()).toBe(serve());
    await (plugin.closeBundle as () => Promise<void>)();
    expect(serve()).toBe(serve());
  });
});

describe('jsonLdGraph, context inside a merged node', () => {
  it('drops @context before merging', () => {
    const graph = jsonLdGraph([
      { '@type': 'Organization', '@id': 'https://a.example#o', name: 'A' },
      { '@type': 'Organization', '@id': 'https://a.example#o', '@context': 'https://schema.org', name: 'B' } as never,
    ]);
    expect(graph['@graph']).toHaveLength(1);
    expect(graph['@graph'][0]).not.toHaveProperty('@context');
  });
});

describe('json-ld builders, optional fields', () => {
  it('organization writes a founding date', () => {
    const node = organization({ name: 'A', url: 'https://a.example', foundingDate: '2019-05-01' });
    expect(node.foundingDate).toBe('2019-05-01');
  });

  it('webSite links a publisher by @id', () => {
    const node = webSite({ name: 'A', url: 'https://a.example', publisherId: 'https://a.example#organization' });
    expect(node.publisher).toEqual({ '@id': 'https://a.example#organization' });
  });

  it('article writes dates given as Date objects and the optional sections', () => {
    const node = article({
      headline: 'H',
      url: 'https://a.example/p',
      datePublished: new Date('2026-01-01T00:00:00Z'),
      dateModified: new Date('2026-02-01T00:00:00Z'),
      author: { name: 'Sam' },
      publisher: { name: 'Acme', url: 'https://acme.example', logo: '/l.png' },
      description: 'A post.',
      articleSection: 'Roasting',
      inLanguage: 'en-GB',
      keywords: ['coffee'],
      image: '/p.jpg',
    });
    expect(node.datePublished).toBe('2026-01-01T00:00:00.000Z');
    expect(node.dateModified).toBe('2026-02-01T00:00:00.000Z');
    expect(node.articleSection).toBe('Roasting');
    expect(node.inLanguage).toBe('en-GB');
    expect(node.description).toBe('A post.');
    expect(node.image).toEqual(['https://a.example/p.jpg']);
  });

  it('offer passes an unknown availability and condition through unchanged', () => {
    const node = offer({
      price: 1,
      priceCurrency: 'USD',
      availability: 'MadeUp' as never,
      itemCondition: 'MadeUp' as never,
      seller: { name: 'Shop', url: 'https://shop.example', logo: '/l.png' },
      priceValidUntil: '2027-01-01',
    });
    expect(node.availability).toBe('MadeUp');
    expect(node.itemCondition).toBe('MadeUp');
    expect((node.seller as Record<string, unknown>)['@type']).toBe('Organization');
    expect(node.priceValidUntil).toBe('2027-01-01');
  });

  it('product writes gtin, mpn, category and reviews', () => {
    const node = product({
      name: 'P',
      url: 'https://a.example/p',
      gtin: '0123456789012',
      mpn: 'MPN-1',
      category: 'Coffee',
      image: '/p.jpg',
      aggregateRating: { ratingValue: 4.5, reviewCount: 3 },
      reviews: [
        { author: 'Dana', ratingValue: 5, body: 'Great', datePublished: '2026-11-01' },
        { author: 'Sam', ratingValue: 4 },
      ],
    });
    expect(node.gtin).toBe('0123456789012');
    expect(node.mpn).toBe('MPN-1');
    expect(node.category).toBe('Coffee');
    expect(node.image).toEqual(['https://a.example/p.jpg']);
    const rating = node.aggregateRating as Record<string, unknown>;
    expect(rating).not.toHaveProperty('bestRating');
    const reviews = node.review as Array<Record<string, unknown>>;
    expect(reviews[0]?.reviewBody).toBe('Great');
    expect(reviews[1]).not.toHaveProperty('reviewBody');
    expect(reviews[1]).not.toHaveProperty('datePublished');
  });

  it('product writes a review date given as a Date', () => {
    const node = product({
      name: 'P',
      url: 'https://a.example/p',
      reviews: [{ author: 'Dana', ratingValue: 5, datePublished: new Date('2026-11-01T00:00:00Z') }],
    });
    const reviews = node.review as Array<Record<string, unknown>>;
    expect(reviews[0]?.datePublished).toBe('2026-11-01T00:00:00.000Z');
  });

  it('localBusiness writes every optional field and unknown day names', () => {
    const node = localBusiness({
      name: 'L',
      url: 'https://a.example',
      address: { addressLocality: 'Portsmouth' },
      description: 'A cafe.',
      image: ['/a.jpg'],
      sameAs: ['https://instagram.com/l'],
      areaServed: ['Portsmouth', 'Rye'],
      openingHours: [{ days: ['Funday'], opens: '08:00', closes: '12:00' }],
    });
    expect(node.description).toBe('A cafe.');
    expect(node.image).toEqual(['https://a.example/a.jpg']);
    expect(node.sameAs).toEqual(['https://instagram.com/l']);
    expect(node.areaServed).toEqual(['Portsmouth', 'Rye']);
    const hours = node.openingHoursSpecification as Array<{ dayOfWeek: string[] }>;
    expect(hours[0]?.dayOfWeek).toEqual(['https://schema.org/Funday']);
  });

  it('softwareApplication writes an image and a rating without bestRating', () => {
    const node = softwareApplication({
      name: 'App',
      url: 'https://a.example/app',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      image: '/app.png',
      aggregateRating: { ratingValue: 4.1, reviewCount: 9 },
    });
    expect(node.image).toEqual(['https://a.example/app.png']);
    expect(node.aggregateRating).not.toHaveProperty('bestRating');
  });

  it('event writes an image and offers without a page URL', () => {
    const node = event({
      name: 'E',
      startDate: '2026-01-01',
      location: { name: 'L' },
      image: '/e.jpg',
      offers: { price: 5, priceCurrency: 'USD' },
    });
    // Without a page URL there is nothing to resolve against, so the path stays as given.
    expect(node.image).toEqual(['/e.jpg']);
    const offers = node.offers as Array<Record<string, unknown>>;
    expect(offers[0]).not.toHaveProperty('@id');
  });
});

describe('validate, JSON-LD given as a plain object', () => {
  it('treats a bare node as one item in the graph', () => {
    const codes = validateSeo({ site, jsonLd: { '@type': 'Organization', '@id': 'https://harborlane.example#o' } }).map(
      (issue) => issue.code,
    );
    expect(codes).toEqual([]);
  });
});

describe('buildSeo with a page that has no images', () => {
  it('writes no og:image tag', () => {
    const artifacts = buildSeo({
      site: { name: 'A', url: 'https://a.example' },
      page: { url: '/a', title: 'A page title here' },
    });
    expect(buildHead({ site: { name: 'A', url: 'https://a.example' }, page: { url: '/a', title: 'A' } }).html).not.toContain(
      'og:image',
    );
    expect(artifacts.head.html).not.toContain('og:image');
  });

  it('keeps llms.txt readable with a single section', () => {
    expect(buildLlmsTxt({ site, routes: [{ url: '/a', title: 'A' }] })).toContain('## Pages');
  });
});

describe('remaining edges', () => {
  it('returns the URL unchanged when it cannot be parsed', () => {
    const snapshot = parsePage('not-a-url', 200, '<title>A</title>');
    const codes = checkPageSnapshot(snapshot).map((issue) => issue.code);
    expect(codes).toContain('CANONICAL_MISSING');
  });

  it('ignores a non-string outDir in a config', async () => {
    const dir = await tempDir();
    const path = join(dir, 'odd.mjs');
    await writeFile(path, `export default { site: { name: 'Odd', url: 'https://odd.example' }, outDir: 42 };`, 'utf8');
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    expect(await runCli(['build', '-c', path], io, { cwd: dir })).toBe(0);
  });

  it('ignores a non-string outDir on a nested config', async () => {
    const dir = await tempDir();
    const path = join(dir, 'odd2.mjs');
    await writeFile(path, `export default { seo: { site: { name: 'Odd', url: 'https://odd.example' } }, outDir: null };`, 'utf8');
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    expect(await runCli(['build', '-c', path], io, { cwd: dir })).toBe(0);
  });

  it('writes no lang or subtitle when nothing provides one', () => {
    const xml = buildAtomFeed({ site: { name: 'A', url: 'https://a.example' }, items: [] });
    expect(xml).not.toContain('<lang>');
    expect(xml).not.toContain('<subtitle>');
  });

  it('renders the JSON-LD script tag', async () => {
    const { jsonLdScriptTag } = await import('../src/jsonld/index.js');
    const tag = jsonLdScriptTag({ '@type': 'Thing', name: '</script>' });
    expect(tag.startsWith('<script type="application/ld+json">')).toBe(true);
    expect(tag).not.toContain('</script><');
  });

  it('writes bestRating on a product rating when it is given', () => {
    const node = product({
      name: 'P',
      url: 'https://a.example/p',
      aggregateRating: { ratingValue: 4.5, reviewCount: 3, bestRating: 5 },
    });
    expect(node.aggregateRating).toHaveProperty('bestRating', 5);
  });

  it('runs main() against process.argv', async () => {
    const { main } = await import('../src/cli.js');
    const write = process.stdout.write.bind(process.stdout);
    const chunks: string[] = [];
    process.stdout.write = ((chunk: string) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    const argv = process.argv;
    process.argv = ['node', 'seoforge', '--version'];
    try {
      await main();
      expect(chunks.join('')).toMatch(/\d+\.\d+\.\d+/);
      expect(process.exitCode).toBe(0);
    } finally {
      process.stdout.write = write;
      process.argv = argv;
      process.exitCode = 0;
    }
  });
});

describe('cli, direct outDir and failing json build', () => {
  it('uses a string outDir from a direct config', async () => {
    const dir = await tempDir();
    const path = join(dir, 'direct.mjs');
    await writeFile(
      path,
      `export default { site: { name: 'Direct', url: 'https://direct.example' }, outDir: 'static' };`,
      'utf8',
    );
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    expect(await runCli(['build', '-c', path], io, { cwd: dir })).toBe(0);
  });

  it('exits 1 from a json build that found errors', async () => {
    const dir = await tempDir();
    const path = join(dir, 'broken.mjs');
    await writeFile(path, `export default { site: { name: 'Bad', url: 'not-a-url' } };`, 'utf8');
    const io = { out: [] as string[], stdout(line: string) { this.out.push(line); }, stderr: () => {} };
    const code = await runCli(['build', '-c', path, '-o', join(dir, 'out'), '--json'], io, { cwd: dir });
    expect(code).toBe(1);
    expect(JSON.parse(io.out.join('\n')).errorCount).toBeGreaterThan(0);
  });

  it('writes to stderr from main when the command is unknown', async () => {
    const { main } = await import('../src/cli.js');
    const write = process.stderr.write.bind(process.stderr);
    const chunks: string[] = [];
    process.stderr.write = ((chunk: string) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    const argv = process.argv;
    process.argv = ['node', 'seoforge', 'nope'];
    try {
      await main();
      expect(chunks.join('')).toContain('unknown command');
      expect(process.exitCode).toBe(2);
    } finally {
      process.stderr.write = write;
      process.argv = argv;
      process.exitCode = 0;
    }
  });
});

describe('cli, refusing to write broken artifacts', () => {
  it('writes nothing when the checks find an error', async () => {
    const dir = await tempDir();
    const path = join(dir, 'broken2.mjs');
    await writeFile(path, `export default { site: { name: 'Bad', url: 'not-a-url' } };`, 'utf8');
    const io = {
      out: [] as string[],
      err: [] as string[],
      stdout(line: string) {
        this.out.push(line);
      },
      stderr(line: string) {
        this.err.push(line);
      },
    };
    const out = join(dir, 'out');

    expect(await runCli(['build', '-c', path, '-o', out], io, { cwd: dir })).toBe(1);
    expect(io.err.join('\n')).toContain('nothing written');
    await expect(readFile(join(out, 'robots.txt'), 'utf8')).rejects.toThrow();
  });

  it('writes anyway with --force', async () => {
    const dir = await tempDir();
    const path = join(dir, 'broken3.mjs');
    await writeFile(path, `export default { site: { name: 'Bad', url: 'not-a-url' } };`, 'utf8');
    const io = {
      out: [] as string[],
      err: [] as string[],
      stdout(line: string) {
        this.out.push(line);
      },
      stderr(line: string) {
        this.err.push(line);
      },
    };
    const out = join(dir, 'out');

    expect(await runCli(['build', '-c', path, '-o', out, '--force'], io, { cwd: dir })).toBe(1);
    expect(await readFile(join(out, 'robots.txt'), 'utf8')).toContain('User-agent:');
  });
});

describe('cli, json output with forced errors', () => {
  it('reports the files it wrote and still exits 1', async () => {
    const dir = await tempDir();
    const path = join(dir, 'broken4.mjs');
    await writeFile(path, `export default { site: { name: 'Bad', url: 'not-a-url' } };`, 'utf8');
    const io = {
      out: [] as string[],
      stdout(line: string) {
        this.out.push(line);
      },
      stderr: () => {},
    };
    const code = await runCli(['build', '-c', path, '-o', join(dir, 'out'), '--json', '--force'], io, { cwd: dir });
    const payload = JSON.parse(io.out.join('\n')) as { written: string[]; errorCount: number };
    expect(code).toBe(1);
    expect(payload.written).toHaveLength(4);
    expect(payload.errorCount).toBeGreaterThan(0);
  });
});

describe('an invalid robots.ai policy', () => {
  it('names the accepted presets instead of crashing', () => {
    for (const bad of ['allow', 'deny', 'deny-training ', 'ALLOW-ALL']) {
      expect(() => aiCrawlerGroups(bad as never)).toThrow(/is not a policy/);
      expect(() => aiPolicySummary(bad as never)).toThrow(/allow-all, deny-training, deny-all/);
    }
  });

  it('still accepts every real preset', () => {
    for (const good of ['allow-all', 'deny-training', 'deny-all'] as const) {
      expect(() => aiCrawlerGroups(good)).not.toThrow();
      expect(() => aiPolicySummary(good)).not.toThrow();
    }
  });
});
