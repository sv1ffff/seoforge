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

console.log('runtime check passed on node', process.version);
