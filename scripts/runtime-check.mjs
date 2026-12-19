// Runs the built package the way a consumer would: through the exports map.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildAtomFeed,
  buildRssFeed,
  buildSeo,
  buildSitemap,
  injectHead,
  event,
  itemList,
  jsonLdGraph,
  organization,
  softwareApplication,
  validateSeo,
  videoObject,
} from 'seoforge';

const site = { name: 'Runtime Check', url: 'https://runtime.example', description: 'Checking the built package.' };
const routes = [
  { url: '/', title: 'Home', description: 'Home page.', lastmod: '2026-12-01' },
  { url: '/docs', title: 'Docs', description: 'Docs page.', lastmod: '2026-12-02' },
];

const artifacts = buildSeo({ site, routes });

assert.deepEqual(Object.keys(artifacts.files).sort(), ['llms-full.txt', 'llms.txt', 'robots.txt', 'sitemap.xml']);
assert.ok(artifacts.sitemap.includes('<loc>https://runtime.example/docs</loc>'));
assert.ok(artifacts.robots.includes('Sitemap: https://runtime.example/sitemap.xml'));
assert.ok(artifacts.llmsTxt.startsWith('# Runtime Check'));
assert.equal(JSON.parse(artifacts.jsonLd)['@graph'].length, 2);
assert.ok(artifacts.head.html.includes('rel="canonical"'));

assert.ok(buildSitemap({ siteUrl: site.url, routes: [{ url: '/x' }] }).includes('/x'));
assert.equal(organization({ name: 'A', url: 'https://a.example' })['@id'], 'https://a.example#organization');
assert.deepEqual(Object.keys(jsonLdGraph([{ '@type': 'Thing' }])), ['@context', '@graph']);
assert.equal(validateSeo({ site: { name: 'A', url: 'https://a.example' } }).length, 0);

assert.ok(buildRssFeed({ site, routes }).includes('<rss version="2.0"'));
assert.ok(buildAtomFeed({ site, routes }).includes('<feed xmlns="http://www.w3.org/2005/Atom">'));
assert.equal(softwareApplication({ name: 'A', url: 'https://a.example', applicationCategory: 'X', operatingSystem: 'Web' })['@type'], 'SoftwareApplication');
assert.equal(itemList({ items: [{ name: 'A', url: '/a' }] })['@type'], 'ItemList');
assert.equal(event({ name: 'E', startDate: '2026-01-01', location: { name: 'L' } })['@type'], 'Event');
assert.equal(videoObject({ name: 'V', description: 'D', thumbnailUrl: '/t.png', uploadDate: '2026-01-01' })['@type'], 'VideoObject');

const { sitemapHandler } = await import('seoforge/next');
const { ogImagePng, ogImageRaster, wrapText } = await import('seoforge/og');

const card = await ogImagePng({ title: 'Runtime check', site: 'seoforge', width: 400, height: 220 });
assert.deepEqual([...card.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
assert.equal(ogImageRaster({ title: 'A', width: 100, height: 60 }).data.length, 100 * 60 * 3);
assert.ok(wrapText('a b c', { size: 70, maxWidth: 400, maxLines: 2 }).lines.length > 0);
const { createSeoHandlers } = await import('seoforge/http');
const { seoIntegration } = await import('seoforge/astro');
const { seoModule } = await import('seoforge/nuxt');
const { auditSite, formatAudit } = await import('seoforge');

assert.equal(typeof seoIntegration, 'function');
assert.equal(typeof seoModule, 'function');
assert.ok(injectHead('<html><head><title>Old</title></head></html>', artifacts.head).includes('rel="canonical"'));
assert.ok(!injectHead('<html><head><title>Old</title></head></html>', artifacts.head).includes('Old'));

const robotsResponse = await createSeoHandlers({ site, routes }).robots();
assert.equal(robotsResponse.headers.get('content-type'), 'text/plain; charset=utf-8');
assert.ok((await robotsResponse.text()).includes('Sitemap:'));
const response = await sitemapHandler({ site: { name: 'A', url: 'https://a.example' } })();
assert.ok((await response.text()).includes('<urlset'));

const { runCli } = await import('seoforge/cli');
const dir = await mkdtemp(join(tmpdir(), 'seoforge-runtime-'));
try {
  const configPath = join(dir, 'seo.config.mjs');
  await writeFile(configPath, `export default ${JSON.stringify({ site, routes })};`, 'utf8');
  const lines = [];
  const code = await runCli(['build', '--config', configPath, '--out', join(dir, 'out')], {
    stdout: (line) => lines.push(line),
    stderr: (line) => lines.push(line),
  });
  assert.equal(code, 0);
  assert.ok((await readFile(join(dir, 'out', 'robots.txt'), 'utf8')).includes('User-agent:'));
} finally {
  await rm(dir, { recursive: true, force: true });
}

// The crawler against a stub, so the audit path is covered without a network.
const stub = async (input) => {
  const url = String(input);
  if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\nSitemap: https://audit.example/sitemap.xml\n');
  if (url.endsWith('/sitemap.xml')) return new Response('<urlset><url><loc>https://audit.example/</loc></url></urlset>');
  if (url.endsWith('/llms.txt')) return new Response('# Audit\n\n> Stub.\n');
  return new Response(
    '<html lang="en"><head><title>Audit stub page with a title</title><meta name="description" content="A stub page used by the runtime check."><link rel="canonical" href="https://audit.example/"><meta name="viewport" content="width=device-width"><meta property="og:title" content="Audit"><meta property="og:description" content="A stub."><meta property="og:image" content="https://audit.example/i.png"><meta name="twitter:card" content="summary"></head><body><h1>Audit</h1><p>Some words on the page so it is not thin.</p></body></html>',
    { headers: { 'content-type': 'text/html' } },
  );
};
const report = await auditSite('https://audit.example/', { fetch: stub, maxPages: 1 });
assert.ok(report.score.total > 0);
assert.ok(formatAudit(report).includes('SEO audit of https://audit.example'));

console.log('runtime check passed on node', process.version);
