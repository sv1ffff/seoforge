import { describe, expect, it } from 'vitest';
import { buildSitemap, buildSitemapFiles, sitemapUrls, SITEMAP_MAX_URLS } from '../src/sitemap.js';
import type { RouteEntry } from '../src/types.js';
import { routes, site } from './fixtures.js';

const base = { siteUrl: site.url };

describe('buildSitemap', () => {
  it('matches the expected document', () => {
    expect(buildSitemap({ ...base, routes })).toMatchSnapshot();
  });

  it('skips excluded routes', () => {
    const urls = sitemapUrls({ ...base, routes });
    expect(urls).not.toContain('https://harborlane.example/draft-launch');
    expect(urls).toHaveLength(6);
  });

  it('resolves relative paths and keeps absolute URLs', () => {
    const urls = sitemapUrls({
      ...base,
      routes: [{ url: '/a' }, { url: 'https://other.example/b' }],
    });
    expect(urls).toEqual(['https://harborlane.example/a', 'https://other.example/b']);
  });

  it('drops duplicate URLs, keeping the first', () => {
    const xml = buildSitemap({
      ...base,
      routes: [{ url: '/a', lastmod: '2026-01-01' }, { url: '/a', lastmod: '2026-02-02' }],
    });
    expect(xml.match(/<loc>/g)).toHaveLength(1);
    expect(xml).toContain('<lastmod>2026-01-01</lastmod>');
  });

  it('escapes ampersands and quotes in URLs', () => {
    const xml = buildSitemap({ ...base, routes: [{ url: '/search?q=beans&sort=new' }] });
    expect(xml).toContain('<loc>https://harborlane.example/search?q=beans&amp;sort=new</loc>');
    expect(xml).not.toContain('&sort=');
  });

  it('only declares the namespaces it uses', () => {
    const plain = buildSitemap({ ...base, routes: [{ url: '/a' }] });
    expect(plain).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(plain).not.toContain('xmlns:image');
    expect(plain).not.toContain('xmlns:xhtml');

    const withImage = buildSitemap({ ...base, routes: [{ url: '/a', images: [{ url: '/a.jpg' }] }] });
    expect(withImage).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(withImage).not.toContain('xmlns:xhtml');
  });

  it('clamps priority into the allowed range and formats it', () => {
    const xml = buildSitemap({
      ...base,
      routes: [
        { url: '/a', priority: 1 },
        { url: '/b', priority: 0.85 },
        { url: '/c', priority: 3 },
      ],
    });
    expect(xml).toContain('<priority>1.0</priority>');
    expect(xml).toContain('<priority>0.85</priority>');
    expect(xml).toContain('<priority>1.0</priority>');
    expect(xml).not.toContain('<priority>3');
  });

  it('applies defaults only where a route is silent', () => {
    const xml = buildSitemap({
      ...base,
      routes: [{ url: '/a' }, { url: '/b', changefreq: 'daily' }],
      defaultChangefreq: 'monthly',
      defaultPriority: 0.5,
    });
    expect(xml.match(/<changefreq>monthly<\/changefreq>/g)).toHaveLength(1);
    expect(xml).toContain('<changefreq>daily</changefreq>');
  });

  it('can force a trailing slash everywhere', () => {
    const xml = buildSitemap({
      ...base,
      routes: [{ url: '/a' }, { url: '/' }],
      trailingSlash: 'always',
    });
    expect(xml).toContain('<loc>https://harborlane.example/a/</loc>');
    expect(xml).toContain('<loc>https://harborlane.example/</loc>');
  });

  it('can turn alternates off', () => {
    const xml = buildSitemap({
      ...base,
      routes: [{ url: '/shop', alternates: { en: '/shop', ar: '/ar/shop' } }],
      includeAlternates: false,
    });
    expect(xml).not.toContain('xhtml:link');
  });

  it('writes compact XML when pretty is off', () => {
    const xml = buildSitemap({ ...base, routes: [{ url: '/a' }], pretty: false });
    expect(xml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://harborlane.example/a</loc></url></urlset>',
    );
  });
});

describe('buildSitemapFiles', () => {
  it('returns one file when the site is small', () => {
    const set = buildSitemapFiles({ ...base, routes });
    expect(Object.keys(set.files)).toEqual(['sitemap.xml']);
    expect(set.entry).toBe('sitemap.xml');
    expect(set.urlCount).toBe(6);
  });

  it('splits past 50,000 URLs into an index', () => {
    const many: RouteEntry[] = Array.from({ length: SITEMAP_MAX_URLS + 1 }, (_, index) => ({
      url: `/p/${index}`,
    }));
    const set = buildSitemapFiles({ ...base, routes: many });

    expect(set.entry).toBe('sitemap-index.xml');
    expect(set.urlCount).toBe(SITEMAP_MAX_URLS + 1);
    expect(Object.keys(set.files).sort()).toEqual(['sitemap-1.xml', 'sitemap-2.xml', 'sitemap-index.xml']);
    expect(set.files['sitemap-1.xml']?.match(/<url>/g)).toHaveLength(SITEMAP_MAX_URLS);
    expect(set.files['sitemap-2.xml']?.match(/<url>/g)).toHaveLength(1);
    expect(set.files['sitemap-index.xml']).toContain('<loc>https://harborlane.example/sitemap-1.xml</loc>');
    expect(set.files['sitemap-index.xml']).toContain('<loc>https://harborlane.example/sitemap-2.xml</loc>');
  });

  it('carries the newest lastmod of each chunk into the index', () => {
    const many: RouteEntry[] = Array.from({ length: SITEMAP_MAX_URLS + 1 }, (_, index) => ({
      url: `/p/${index}`,
      lastmod: index === 3 ? '2026-05-05' : '2026-01-01',
    }));
    const set = buildSitemapFiles({ ...base, routes: many });
    expect(set.files['sitemap-index.xml']).toContain('<lastmod>2026-05-05</lastmod>');
  });
});
