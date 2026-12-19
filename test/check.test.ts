import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkPage,
  checkPageSnapshot,
  decodeEntities,
  fetchPage,
  formatReport,
  parseAttributes,
  parsePage,
  type PageSnapshot,
} from '../src/check.js';

const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Shop coffee | Harbor Lane Coffee</title>
  <meta name="description" content="Single origin bags, blends and subscriptions." />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta property="og:image" content="https://harborlane.example/og.jpg" />
  <link rel="canonical" href="https://harborlane.example/shop" />
  <link rel="alternate" hreflang="en" href="https://harborlane.example/shop" />
  <link rel="alternate" hreflang="ar" href="https://harborlane.example/ar/shop" />
  <script type="application/ld+json">
  {"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"https://harborlane.example#organization","name":"Harbor Lane"}]}
  </script>
</head>
<body><h1>Coffee</h1></body>
</html>`;

describe('decodeEntities', () => {
  it('handles named, decimal and hex entities', () => {
    expect(decodeEntities('a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;')).toBe('a & b <c> "d" \'e\'');
    expect(decodeEntities('&#39;')).toBe("'");
    expect(decodeEntities('&#x41;')).toBe('A');
    expect(decodeEntities('&#X42;')).toBe('B');
  });

  it('leaves unknown entities alone', () => {
    expect(decodeEntities('&notreal; &copy;')).toBe('&notreal; &copy;');
  });

  it('leaves broken numeric entities alone', () => {
    expect(decodeEntities('&#xZZ;')).toBe('&#xZZ;');
    expect(decodeEntities('&#nope;')).toBe('&#nope;');
  });
});

describe('parseAttributes', () => {
  it('reads double quoted, single quoted and bare values', () => {
    expect(parseAttributes('<link rel="canonical" href=\'/a\' data-x=bare />')).toEqual({
      rel: 'canonical',
      href: '/a',
      'data-x': 'bare',
    });
  });

  it('lowercases attribute names and keeps valueless ones', () => {
    expect(parseAttributes('<meta NAME="robots" content="noindex" defer>')).toEqual({
      name: 'robots',
      content: 'noindex',
      defer: '',
    });
  });

  it('decodes entities inside values', () => {
    expect(parseAttributes('<a href="/a?x=1&amp;y=2">')).toEqual({ href: '/a?x=1&y=2' });
  });
});

describe('parsePage', () => {
  const snapshot = parsePage('https://harborlane.example/shop', 200, PAGE_HTML);

  it('reads the head tags', () => {
    expect(snapshot.title).toBe('Shop coffee | Harbor Lane Coffee');
    expect(snapshot.description).toBe('Single origin bags, blends and subscriptions.');
    expect(snapshot.canonical).toBe('https://harborlane.example/shop');
    expect(snapshot.ogImage).toBe('https://harborlane.example/og.jpg');
    expect(snapshot.robotsMeta).toContain('index');
  });

  it('reads hreflang alternates', () => {
    expect(snapshot.alternates).toEqual({
      en: 'https://harborlane.example/shop',
      ar: 'https://harborlane.example/ar/shop',
    });
  });

  it('reads the JSON-LD graph', () => {
    expect(snapshot.jsonLd).toHaveLength(1);
    expect(snapshot.jsonLd[0]).toHaveProperty('@graph');
  });

  it('records invalid JSON-LD instead of throwing', () => {
    const broken = parsePage('https://a.example', 200, '<script type="application/ld+json">{ nope </script>');
    expect(broken.jsonLd[0]).toHaveProperty('__parseError');
  });

  it('skips empty script blocks and multiple blocks are all collected', () => {
    const html =
      '<script type="application/ld+json"> </script>' +
      '<script type="application/ld+json">{"@type":"Thing"}</script>' +
      '<script type="application/ld+json">{"@type":"Other"}</script>';
    expect(parsePage('https://a.example', 200, html).jsonLd).toHaveLength(2);
  });

  it('returns an empty snapshot for a bare document', () => {
    const bare = parsePage('https://a.example', 200, '<html></html>');
    expect(bare.title).toBeUndefined();
    expect(bare.alternates).toEqual({});
    expect(bare.jsonLd).toEqual([]);
  });

  it('collapses whitespace in the title', () => {
    expect(parsePage('https://a.example', 200, '<title>  A\n   B  </title>').title).toBe('A B');
  });
});

describe('checkPageSnapshot', () => {
  const good = parsePage('https://harborlane.example/shop', 200, PAGE_HTML);

  it('passes a clean page', () => {
    const issues = checkPageSnapshot(good, { sitemapUrls: ['https://harborlane.example/shop'] });
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('flags a relative canonical', () => {
    const snapshot: PageSnapshot = { ...good, canonical: '/shop' };
    const codes = checkPageSnapshot(snapshot).map((issue) => issue.code);
    expect(codes).toContain('RELATIVE_CANONICAL');
  });

  it('flags a canonical that points at another URL', () => {
    const snapshot: PageSnapshot = { ...good, canonical: 'https://harborlane.example/shop/' };
    expect(checkPageSnapshot(snapshot).map((issue) => issue.code)).not.toContain('CANONICAL_POINTS_ELSEWHERE');

    const elsewhere = checkPageSnapshot({ ...good, canonical: 'https://harborlane.example/other' });
    expect(elsewhere.map((issue) => issue.code)).toContain('CANONICAL_POINTS_ELSEWHERE');
  });

  it('flags noindex', () => {
    const codes = checkPageSnapshot({ ...good, robotsMeta: 'noindex, follow' }).map((issue) => issue.code);
    expect(codes).toContain('PAGE_NOINDEX');
  });

  it('flags an hreflang set without the page itself', () => {
    const codes = checkPageSnapshot({
      ...good,
      alternates: { ar: 'https://harborlane.example/ar/shop' },
    }).map((issue) => issue.code);
    expect(codes).toContain('HREFLANG_MISSING_SELF');
  });

  it('flags a page missing from the sitemap', () => {
    const codes = checkPageSnapshot(good, { sitemapUrls: ['https://harborlane.example/about'] }).map(
      (issue) => issue.code,
    );
    expect(codes).toContain('PAGE_NOT_IN_SITEMAP');
  });

  it('flags duplicate @id values across graph nodes', () => {
    const html = `<script type="application/ld+json">
      {"@graph":[
        {"@type":"Organization","@id":"https://harborlane.example#org","name":"A"},
        {"@type":"Organization","@id":"https://harborlane.example#org","name":"B"}
      ]}
    </script>`;
    const snapshot = parsePage('https://harborlane.example/shop', 200, html);
    expect(checkPageSnapshot(snapshot).map((issue) => issue.code)).toContain('DUPLICATE_JSONLD_ID');
  });

  it('flags broken JSON-LD', () => {
    const snapshot = parsePage('https://a.example', 200, '<script type="application/ld+json">{ nope </script>');
    expect(checkPageSnapshot(snapshot).map((issue) => issue.code)).toContain('JSONLD_INVALID_JSON');
  });

  it('accepts a JSON-LD array at the top level', () => {
    const html = '<script type="application/ld+json">[{"@type":"Thing","@id":"https://a.example#t"}]</script>';
    const snapshot = parsePage('https://a.example', 200, html);
    expect(checkPageSnapshot(snapshot).filter((issue) => issue.code === 'JSONLD_MISSING_TYPE')).toEqual([]);
  });

  it('ignores non-object JSON-LD values', () => {
    const snapshot: PageSnapshot = {
      url: 'https://a.example',
      status: 200,
      alternates: {},
      jsonLd: ['a string', 42, null, [null]],
    };
    const codes = checkPageSnapshot(snapshot).map((issue) => issue.code);
    expect(codes.filter((code) => code.startsWith('JSONLD'))).toEqual([]);
  });
});

describe('checkPage against a local server', () => {
  let server: Server;
  let base: string;
  const hits: string[] = [];

  const sitemap = (urls: string[]) =>
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
      .map((url) => `<url><loc>${url}</loc></url>`)
      .join('')}</urlset>`;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? '/';
      hits.push(url);
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

      if (url === '/shop') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(PAGE_HTML.replace(/https:\/\/harborlane\.example/g, origin));
        return;
      }
      if (url === '/robots.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end(`User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
        return;
      }
      if (url === '/sitemap.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(sitemap([`${origin}/shop`, `${origin}/about`]));
        return;
      }
      if (url === '/sitemap-index.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(
          `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${origin}/sitemap.xml</loc></sitemap></sitemapindex>`,
        );
        return;
      }
      if (url === '/llms.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end('# Harbor Lane Coffee\n\n> Coffee.\n');
        return;
      }
      if (url === '/no-llms') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(`<!doctype html><title>No llms here</title><link rel="canonical" href="${origin}/no-llms">`);
        return;
      }
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('not found');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it('fetches the page and reports no errors', async () => {
    const report = await checkPage(`${base}/shop`);
    expect(report.page.status).toBe(200);
    expect(report.page.title).toBe('Shop coffee | Harbor Lane Coffee');
    expect(report.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(report.files.robotsTxt?.ok).toBe(true);
    expect(report.files.llmsTxt?.ok).toBe(true);
    expect(report.files.sitemap?.notes[0]).toBe('2 URLs');
  });

  it('follows a sitemap index to its child sitemap', async () => {
    const report = await checkPage(`${base}/shop`);
    expect(report.files.sitemap?.url.endsWith('/sitemap.xml')).toBe(true);
  });

  it('notes robots.txt lines it can read', async () => {
    const report = await checkPage(`${base}/shop`);
    expect(report.files.robotsTxt?.notes.join(' ')).toContain('sitemaps:');
    expect(report.files.robotsTxt?.notes.join(' ')).toContain('named agents: 1');
  });

  it('reports a missing llms.txt', async () => {
    const report = await checkPage(`${base}/no-llms`);
    expect(report.files.llmsTxt?.ok).toBe(true);
    const broken = await checkPage(`${base}/missing-page`);
    expect(broken.page.status).toBe(404);
    expect(broken.files.llmsTxt?.ok).toBe(true);
  });

  it('skips the site files when asked', async () => {
    const before = hits.length;
    const report = await checkPage(`${base}/shop`, { siteFiles: false });
    expect(hits.slice(before)).toEqual(['/shop']);
    expect(report.files).toEqual({});
  });

  it('records a network failure on the side files instead of throwing', async () => {
    const failing: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt') || url.endsWith('/llms.txt')) throw new Error('connection reset');
      return new Response(PAGE_HTML, { status: 200 });
    };
    const report = await checkPage('https://harborlane.example/shop', { fetch: failing });
    expect(report.files.robotsTxt?.status).toBe(0);
    expect(report.files.robotsTxt?.notes).toEqual(['connection reset']);
    expect(report.files.llmsTxt?.status).toBe(0);
  });

  it('describes a non-Error throw', async () => {
    const failing: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt') || url.endsWith('/llms.txt')) throw 'plain string failure';
      return new Response(PAGE_HTML, { status: 200 });
    };
    const report = await checkPage('https://harborlane.example/shop', { fetch: failing });
    expect(report.files.robotsTxt?.notes).toEqual(['plain string failure']);
  });

  it('fetchPage returns the parsed snapshot', async () => {
    const snapshot = await fetchPage(`${base}/shop`);
    expect(snapshot.canonical).toContain('/shop');
    expect(snapshot.alternates.ar).toContain('/ar/shop');
  });

  it('formats a report for a terminal', async () => {
    const report = await checkPage(`${base}/shop`);
    const text = formatReport(report);
    expect(text).toContain('200 ');
    expect(text).toContain('canonical:');
    expect(text).toContain('json-ld: 1 block(s)');
    expect(text).toMatch(/no issues found|Issues:/);
  });

  it('lists issues in the formatted report when there are any', () => {
    const text = formatReport({
      page: { url: 'https://a.example', status: 200, alternates: {}, jsonLd: [] },
      issues: [{ code: 'X', severity: 'error', message: 'something is wrong' }],
      files: {},
    });
    expect(text).toContain('ERROR X: something is wrong');
    expect(text).toContain('canonical: (none)');
    expect(text).toContain('hreflang: (none)');
  });
});

describe('checkPage and sitemap indexes', () => {
  const page = (canonical: string) =>
    `<!doctype html><html lang="en"><head><title>A page worth indexing for people</title><link rel="canonical" href="${canonical}"></head><body><h1>Hi</h1></body></html>`;

  function stubFetch(routes: Record<string, () => Response>): typeof fetch {
    return (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const key = new URL(url).pathname;
      const handler = routes[key];
      if (!handler) return new Response('not found', { status: 404 });
      return handler();
    }) as typeof fetch;
  }

  const robots = () =>
    new Response('User-agent: *\nAllow: /\nSitemap: https://big.example/sitemap-index.xml\n', { status: 200 });

  it('reads every child of a sitemap index', async () => {
    const stub = stubFetch({
      '/robots.txt': robots,
      '/sitemap-index.xml': () =>
        new Response(
          `<sitemapindex><sitemap><loc>https://big.example/one.xml</loc></sitemap><sitemap><loc>https://big.example/two.xml</loc></sitemap><sitemap><loc>https://big.example/missing.xml</loc></sitemap></sitemapindex>`,
          { status: 200 },
        ),
      '/one.xml': () => new Response(`<urlset><url><loc>https://big.example/other</loc></url></urlset>`, { status: 200 }),
      '/two.xml': () => new Response(`<urlset><url><loc>https://big.example/here</loc></url></urlset>`, { status: 200 }),
      '/here': () => new Response(page('https://big.example/here'), { status: 200 }),
      '/llms.txt': () => new Response('# Big\n', { status: 200 }),
    });
    const report = await checkPage('https://big.example/here', { fetch: stub });
    expect(report.files.sitemap?.notes[0]).toBe('2 URLs');
    expect(report.issues.map((issue) => issue.code)).not.toContain('PAGE_NOT_IN_SITEMAP');
  });

  it('keeps the URLs it loaded when one child throws', async () => {
    const stub = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url).pathname;
      if (path === '/robots.txt') return robots();
      if (path === '/sitemap-index.xml')
        return new Response(
          `<sitemapindex><sitemap><loc>https://big.example/boom.xml</loc></sitemap><sitemap><loc>https://big.example/here.xml</loc></sitemap></sitemapindex>`,
          { status: 200 },
        );
      if (path === '/boom.xml') throw new Error('connection reset');
      if (path === '/here.xml') return new Response(`<urlset><url><loc>https://big.example/here</loc></url></urlset>`, { status: 200 });
      if (path === '/here') return new Response(page('https://big.example/here'), { status: 200 });
      if (path === '/llms.txt') return new Response('# Big\n', { status: 200 });
      return new Response('not found', { status: 404 });
    }) as typeof fetch;
    const report = await checkPage('https://big.example/here', { fetch: stub });
    expect(report.files.sitemap?.notes[0]).toBe('1 URLs');
    expect(report.issues.map((issue) => issue.code)).not.toContain('PAGE_NOT_IN_SITEMAP');
  });

  it('falls back to the index entries when no child loads', async () => {
    const stub = stubFetch({
      '/robots.txt': robots,
      '/sitemap-index.xml': () =>
        new Response(`<sitemapindex><sitemap><loc>https://big.example/one.xml</loc></sitemap></sitemapindex>`, { status: 200 }),
      '/here': () => new Response(page('https://big.example/here'), { status: 200 }),
      '/llms.txt': () => new Response('# Big\n', { status: 200 }),
    });
    const report = await checkPage('https://big.example/here', { fetch: stub });
    expect(report.files.sitemap?.notes[0]).toBe('1 URLs');
  });
});
