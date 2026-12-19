// Runs the built package the way a consumer would: through the exports map.
import assert from 'node:assert/strict';
import { buildSeo, buildSitemap, jsonLdGraph, organization, validateSeo } from 'seoforge';

const artifacts = buildSeo({
  site: { name: 'Runtime Check', url: 'https://runtime.example', description: 'Checking the built package.' },
  routes: [
    { url: '/', title: 'Home', description: 'Home page.', lastmod: '2026-12-01' },
    { url: '/docs', title: 'Docs', description: 'Docs page.', lastmod: '2026-12-02' },
  ],
});

assert.deepEqual(Object.keys(artifacts.files).sort(), ['llms-full.txt', 'llms.txt', 'robots.txt', 'sitemap.xml']);
assert.ok(artifacts.sitemap.includes('<loc>https://runtime.example/docs</loc>'));
assert.ok(artifacts.robots.includes('Sitemap: https://runtime.example/sitemap.xml'));
assert.ok(artifacts.llmsTxt.startsWith('# Runtime Check'));
assert.equal(JSON.parse(artifacts.jsonLd)['@graph'].length, 2);
assert.ok(artifacts.head.html.includes('rel="canonical"'));

assert.ok(buildSitemap({ siteUrl: 'https://a.example', routes: [{ url: '/x' }] }).includes('/x'));
assert.equal(organization({ name: 'A', url: 'https://a.example' })['@id'], 'https://a.example#organization');
assert.deepEqual(Object.keys(jsonLdGraph([{ '@type': 'Thing' }])), ['@context', '@graph']);
assert.equal(validateSeo({ site: { name: 'A', url: 'https://a.example' } }).length, 0);

const { sitemapHandler } = await import('seoforge/next');
const response = await sitemapHandler({ site: { name: 'A', url: 'https://a.example' } })();
assert.ok((await response.text()).includes('<urlset'));

console.log('runtime check passed on node', process.version);
