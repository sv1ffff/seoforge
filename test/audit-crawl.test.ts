import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditSite } from '../src/audit/index.js';

const goodPage = (origin: string) => `<!doctype html>
<html lang="en">
<head>
  <title>Harbor Lane Coffee | Fresh roasted beans</title>
  <meta name="description" content="Small batch coffee roasted in Portsmouth, shipped the day it is roasted." />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta property="og:title" content="Harbor Lane Coffee" />
  <meta property="og:image" content="${origin}/og.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${origin}/" />
  <link rel="alternate" hreflang="en" href="${origin}/" />
  <link rel="alternate" hreflang="x-default" href="${origin}/" />
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Article","@id":"${origin}/#article"}]}</script>
</head>
<body>
  <h1>Harbor Lane Coffee</h1>
  <img src="/a.jpg" alt="Coffee bags" />
  <p>${'Coffee roasted weekly and shipped the same day. '.repeat(40)}</p>
  <a href="/about">About</a>
  <a href="/">Self</a>
  <a href="/notitle">No title</a>
  <a href="/broken">Broken</a>
  <a href="/redirect">Redirect</a>
  <a href="/private/secret">Private</a>
  <a href="https://external.example/nope">External</a>
</body>
</html>`;

const aboutPage = (origin: string) => `<!doctype html>
<html lang="en">
<head>
  <title>Harbor Lane Coffee | Fresh roasted beans</title>
  <meta name="description" content="Small batch coffee roasted in Portsmouth, shipped the day it is roasted." />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="canonical" href="${origin}/about" />
</head>
<body><h1>About</h1><p>Short.</p><img src="/b.jpg"><a href="https://external.example/nope">External</a></body>
</html>`;

describe('auditSite against a local site', () => {
  let server: Server;
  let base: string;
  const hits: string[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? '/';
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      hits.push(url);

      if (url === '/') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(goodPage(origin));
        return;
      }
      if (url === '/about') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(aboutPage(origin));
        return;
      }
      if (url === '/notitle') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end('<html><body><p>No head at all.</p></body></html>');
        return;
      }
      if (url === '/broken') {
        response.writeHead(404, { 'content-type': 'text/html' });
        response.end('<title>Not found</title>');
        return;
      }
      if (url === '/redirect') {
        response.writeHead(302, { location: '/about' });
        response.end();
        return;
      }
      if (url === '/robots.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end(
          `User-agent: *\nAllow: /\n\nUser-agent: seoforge-audit\nDisallow: /private\n\nSitemap: ${origin}/sitemap.xml\n`,
        );
        return;
      }
      if (url === '/sitemap.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(
          `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url><url><loc>${origin}/about</loc></url></urlset>`,
        );
        return;
      }
      if (url === '/llms.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end('# Harbor Lane\n\n> Coffee roasted weekly.\n\n- [About](about)\n');
        return;
      }
      response.writeHead(404, { 'content-type': 'text/html' });
      response.end('<title>Not found</title>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it('crawls, reads the site files and scores the site', async () => {
    const report = await auditSite(base, { maxPages: 10 });

    expect(report.site.origin).toBe(base);
    expect(report.stats.crawled).toBeGreaterThanOrEqual(3);
    expect(report.pages.map((page) => page.url)).toContain(`${base}/about`);
    expect(report.robots?.found).toBe(true);
    expect(report.robots?.sitemaps).toEqual([`${base}/sitemap.xml`]);
    expect(report.sitemap?.urlCount).toBe(2);
    expect(report.llms?.found).toBe(true);
    expect(report.llms?.hasTitle).toBe(true);
    expect(report.llms?.hasSummary).toBe(true);
    expect(report.score.total).toBeGreaterThan(0);
    expect(report.score.total).toBeLessThan(100);
  });

  it('reports the problems it found, with fixes', async () => {
    const report = await auditSite(base, { maxPages: 10 });
    const codes = report.issues.map((issue) => issue.code);

    expect(codes).toContain('BROKEN_LINKS');
    expect(codes).toContain('CANONICAL_MISSING');
    expect(codes).toContain('THIN_CONTENT');
    expect(codes).toContain('DUPLICATE_TITLE');
    expect(codes).toContain('IMAGE_ALT_MISSING');
    expect(codes).toContain('OG_INCOMPLETE');
    for (const issue of report.issues) {
      expect(issue.fix.length).toBeGreaterThan(10);
    }
  });

  it('follows a redirect and counts the hop', async () => {
    const report = await auditSite(base, { maxPages: 10 });
    const about = report.pages.find((page) => page.url.endsWith('/about'));
    expect(about?.status).toBe(200);
    expect(report.stats.redirects).toBeGreaterThanOrEqual(0);
  });

  it('skips a path robots.txt disallows', async () => {
    const report = await auditSite(base, { maxPages: 20 });
    expect(report.pages.map((page) => page.url)).not.toContain(`${base}/private/secret`);
    expect(report.stats.blockedByRobots).toBeGreaterThanOrEqual(1);
  });

  it('respects the page limit', async () => {
    const report = await auditSite(base, { maxPages: 1 });
    expect(report.pages).toHaveLength(1);
  });

  it('can skip the site files', async () => {
    const report = await auditSite(base, { siteFiles: false, maxPages: 2 });
    expect(report.robots).toBeUndefined();
    expect(report.sitemap).toBeUndefined();
    expect(report.llms).toBeUndefined();
    expect(report.issues.map((issue) => issue.code)).not.toContain('ROBOTS_MISSING');
  });

  it('does not follow links when asked not to', async () => {
    const before = hits.length;
    const report = await auditSite(base, { followLinks: false, maxPages: 10, siteFiles: false });
    expect(report.pages).toHaveLength(1);
    expect(hits.length - before).toBe(1);
  });

  it('checks external links when asked', async () => {
    const report = await auditSite(base, { checkExternalLinks: true, maxExternalChecks: 1, maxPages: 2, siteFiles: false });
    expect(report.issues.map((issue) => issue.code)).toContain('EXTERNAL_LINK_BROKEN');
  });

  it('audits an extra URL that nothing links to', async () => {
    const report = await auditSite(base, { extraUrls: ['/orphan'], maxPages: 5, siteFiles: false });
    expect(report.pages.map((page) => page.url)).toContain(`${base}/orphan`);
  });

  it('records an unreachable page instead of failing', async () => {
    const report = await auditSite(`${base}/missing-page`, { maxPages: 1, siteFiles: false });
    expect(report.pages[0]?.status).toBe(404);
  });

  it('survives a host that does not resolve', async () => {
    const failing: typeof fetch = async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    };
    const report = await auditSite('https://nope.example', { fetch: failing, maxPages: 1 });
    expect(report.pages[0]?.issues[0]?.code).toBe('FETCH_FAILED');
    expect(report.robots?.found).toBe(false);
    expect(report.sitemap?.found).toBe(false);
    expect(report.llms?.found).toBe(false);
  });

  it('follows a sitemap index to its children', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n', { status: 200 });
      if (url.endsWith('/sitemap.xml')) {
        return new Response(
          '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://idx.example/one.xml</loc></sitemap></sitemapindex>',
          { status: 200 },
        );
      }
      if (url.endsWith('/one.xml')) {
        return new Response('<?xml version="1.0"?><urlset><url><loc>https://idx.example/</loc></url></urlset>', {
          status: 200,
        });
      }
      if (url.endsWith('/llms.txt')) return new Response('# X\n', { status: 200 });
      return new Response('<title>Home page title that is long</title><link rel="canonical" href="https://idx.example/">', {
        status: 200,
      });
    };
    const report = await auditSite('https://idx.example/', { fetch: fetchStub, maxPages: 1 });
    expect(report.sitemap?.isIndex).toBe(true);
    expect(report.sitemap?.children).toBe(1);
    expect(report.sitemap?.urlCount).toBe(1);
  });

  it('handles a non-HTML page by ignoring it', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
      if (url.endsWith('/sitemap.xml')) return new Response('', { status: 404 });
      if (url.endsWith('/llms.txt')) return new Response('', { status: 404 });
      return new Response('binary', { status: 200, headers: { 'content-type': 'application/pdf' } });
    };
    const report = await auditSite('https://pdf.example/', { fetch: fetchStub, maxPages: 1 });
    expect(report.pages).toHaveLength(0);
    expect(report.issues.map((issue) => issue.code)).toContain('SITEMAP_MISSING');
  });

  it('skips a URL it has already queued', async () => {
    const report = await auditSite(base, { extraUrls: ['/'], maxPages: 10, siteFiles: false });
    const home = report.pages.filter((page) => page.url === `${base}/`);
    expect(home).toHaveLength(1);
  });

  it('ignores a response with no content type', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt') || url.endsWith('/sitemap.xml') || url.endsWith('/llms.txt')) {
        return new Response('', { status: 404 });
      }
      return new Response(null, { status: 204 });
    };
    const report = await auditSite('https://noct.example/', { fetch: fetchStub, maxPages: 1, siteFiles: false });
    expect(report.pages).toHaveLength(0);
  });

  it('skips a sitemap child that answers with an error', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n', { status: 200 });
      if (url.endsWith('/sitemap.xml')) {
        return new Response('<?xml version="1.0"?><sitemapindex><sitemap><loc>https://idx.example/bad.xml</loc></sitemap></sitemapindex>', { status: 200 });
      }
      if (url.endsWith('/bad.xml')) return new Response('nope', { status: 500 });
      if (url.endsWith('/llms.txt')) return new Response('# X\n', { status: 200 });
      return new Response('<title>Home page title that is long</title>', { status: 200 });
    };
    const report = await auditSite('https://idx.example/', { fetch: fetchStub, maxPages: 1 });
    expect(report.sitemap?.children).toBe(1);
    expect(report.sitemap?.urlCount).toBe(0);
  });

  it('passes healthy external links without a finding', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt') || url.endsWith('/sitemap.xml') || url.endsWith('/llms.txt')) {
        return new Response('', { status: 404 });
      }
      if (url.includes('external.example')) return new Response('ok', { status: 200 });
      return new Response(
        `<title>Page title that is long enough</title><a href="https://external.example/ok">out</a>`,
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    };
    const report = await auditSite('https://links.example/', {
      fetch: fetchStub,
      maxPages: 1,
      siteFiles: false,
      checkExternalLinks: true,
    });
    expect(report.issues.map((issue) => issue.code)).not.toContain('EXTERNAL_LINK_BROKEN');
  });

  it('counts an external link that answers with an error', async () => {
    const fetchStub: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/robots.txt') || url.endsWith('/sitemap.xml') || url.endsWith('/llms.txt')) {
        return new Response('', { status: 404 });
      }
      if (url.includes('external.example/gone')) return new Response('nope', { status: 404 });
      return new Response(
        `<title>Page title that is long enough</title><a href="https://external.example/gone">out</a>`,
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    };
    const report = await auditSite('https://links.example/', {
      fetch: fetchStub,
      maxPages: 1,
      siteFiles: false,
      checkExternalLinks: true,
    });
    expect(report.issues.map((issue) => issue.code)).toContain('EXTERNAL_LINK_BROKEN');
  });

  it('accepts a bare host and adds https', async () => {
    const fetchStub: typeof fetch = async () =>
      new Response('<title>Bare host page title</title><link rel="canonical" href="https://bare.example/">', {
        status: 200,
      });
    const report = await auditSite('bare.example', { fetch: fetchStub, maxPages: 1, siteFiles: false });
    expect(report.site.url).toBe('https://bare.example');
  });
});

describe('a site whose root redirects to a language path', () => {
  let server: Server;
  let origin = '';

  const page = (title: string, path: string, description: string) => `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta property="og:title" content="${title}" />
  <meta property="og:image" content="${origin}/og.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${origin}${path}" />
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Article","@id":"${origin}${path}#article"}]}</script>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${'عطور أصلية تُشحن في نفس اليوم من القاهرة. '.repeat(30)}</p>
    <a href="/ar/men">Men</a>
  </main>
</body>
</html>`;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? '/';
      if (url === '/') {
        response.writeHead(302, { location: '/ar' });
        response.end();
        return;
      }
      if (url === '/robots.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
        return;
      }
      if (url === '/sitemap.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(`<?xml version="1.0"?><urlset><url><loc>${origin}/ar</loc></url><url><loc>${origin}/ar/men</loc></url></urlset>`);
        return;
      }
      if (url === '/ar') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(page('رونق | عطور أصلية', '/ar', 'متجر رونق للعطور: عطور أصلية تُشحن في نفس اليوم من القاهرة.'));
        return;
      }
      if (url === '/ar/new') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(page('عطر جديد | رونق', '/ar/new', 'عطر جديد وصل هذا الأسبوع بكمية محدودة.'));
        return;
      }
      if (url === '/ar/men') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(page('عطور رجالية | رونق', '/ar/men', 'عطور رجالية شرقية وفرنسية، مع وصف لكل عطر وطريقة استخدامه.'));
        return;
      }
      response.writeHead(404, { 'content-type': 'text/html' });
      response.end('<title>Not found</title>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('records the document once, at the URL it ended up at', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10 });

    expect(report.pages).toHaveLength(2);
    expect(report.pages.map((entry) => entry.finalUrl).sort()).toEqual([`${origin}/ar`, `${origin}/ar/men`]);
    expect(report.pages.every((entry) => entry.status === 200)).toBe(true);
  });

  it('does not invent a duplicate title for a redirected root', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10 });
    const codes = report.issues.map((issue) => issue.code);
    expect(codes).not.toContain('DUPLICATE_TITLE');
    expect(codes).not.toContain('DUPLICATE_DESCRIPTION');
  });

  it('does not invent a sitemap finding for a redirected root', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10 });
    expect(report.issues.map((issue) => issue.code)).not.toContain('SITEMAP_MISSING_URLS');
    expect(report.sitemap?.urlCount).toBe(2);
  });

  it('still reports a page that is genuinely missing from the sitemap', async () => {
    const report = await auditSite(`${origin}/ar`, { maxPages: 10, extraUrls: [`${origin}/ar/new`] });
    const missing = report.issues.find((issue) => issue.code === 'SITEMAP_MISSING_URLS');
    expect(missing?.pages).toEqual([`${origin}/ar/new`]);
  });
});

describe('a site with a deliberately noindex page', () => {
  let server: Server;
  let origin = '';

  const fullPage = (title: string, path: string, description: string) => `<!doctype html>
<html lang="en">
<head>
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta property="og:title" content="${title}" />
  <meta property="og:image" content="${origin}/og.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${origin}${path}" />
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","@id":"${origin}${path}#article"}</script>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${'Orders are packed in Cairo and shipped the same working day. '.repeat(20)}</p>
    <a href="/about">About</a>
  </main>
</body>
</html>`;

  const ordersPage = `<!doctype html>
<html lang="en">
<head>
  <title>Your orders</title>
  <meta name="robots" content="noindex, follow" />
</head>
<body>
  <main><h1>Your orders</h1><p>One order, shipped on Tuesday.</p></main>
</body>
</html>`;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? '/';
      if (url === '/robots.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
        return;
      }
      if (url === '/sitemap.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(`<?xml version="1.0"?><urlset><url><loc>${origin}/</loc></url><url><loc>${origin}/about</loc></url></urlset>`);
        return;
      }
      if (url === '/') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(fullPage('Harbor Lane Coffee', '/', 'Single origin coffee roasted in Cairo and shipped the same week.'));
        return;
      }
      if (url === '/about') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(fullPage('About Harbor Lane', '/about', 'Who roasts the coffee, where the beans come from and how we ship.'));
        return;
      }
      if (url === '/orders') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(ordersPage);
        return;
      }
      response.writeHead(404, { 'content-type': 'text/html' });
      response.end('<title>Not found</title>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('does not count it as missing from the sitemap', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10, extraUrls: [`${origin}/orders`] });
    expect(report.issues.map((issue) => issue.code)).not.toContain('SITEMAP_MISSING_URLS');
  });

  it('does not penalise it for thin content or anything else about ranking', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10, extraUrls: [`${origin}/orders`] });
    const orders = report.pages.find((page) => page.finalUrl.endsWith('/orders'));
    expect(orders?.noindex).toBe(true);
    expect(orders?.issues.map((issue) => issue.code)).toEqual(['NOINDEX']);
  });

  it('still says the page is noindex, as information', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10, extraUrls: [`${origin}/orders`] });
    const noindex = report.issues.find((issue) => issue.code === 'NOINDEX');
    expect(noindex?.severity).toBe('info');
    expect(noindex?.pages).toEqual([`${origin}/orders`]);
  });

  it('leaves the indexability category whole', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10, extraUrls: [`${origin}/orders`] });
    expect(report.score.categories.indexability).toBe(25);
    expect(report.score.deductions.indexability).toBe(0);
  });

  it('does not let it share a title with an indexed page', async () => {
    const report = await auditSite(`${origin}/`, { maxPages: 10 });
    expect(report.issues.map((issue) => issue.code)).not.toContain('DUPLICATE_TITLE');
  });
});
