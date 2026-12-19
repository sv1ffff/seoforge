import { describe, expect, it } from 'vitest';
import { buildSeo, normalizeSiteUrl } from '../src/build.js';
import { SITEMAP_MAX_URLS } from '../src/sitemap.js';
import { buildOptions, site } from './fixtures.js';

describe('buildSeo', () => {
  const artifacts = buildSeo(buildOptions);

  it('matches the expected artifacts', () => {
    expect({
      sitemap: artifacts.sitemap,
      robots: artifacts.robots,
      llmsTxt: artifacts.llmsTxt,
      llmsFullTxt: artifacts.llmsFullTxt,
      jsonLd: artifacts.jsonLd,
      head: artifacts.head.html,
    }).toMatchSnapshot();
  });

  it('returns every file the adapters need', () => {
    expect(Object.keys(artifacts.files).sort()).toEqual(['llms-full.txt', 'llms.txt', 'robots.txt', 'sitemap.xml']);
  });

  it('points robots.txt at the sitemap it generated', () => {
    expect(artifacts.robots).toContain('Sitemap: https://harborlane.example/sitemap.xml');
  });

  it('builds a graph with one context and no duplicate ids', () => {
    const graph = JSON.parse(artifacts.jsonLd) as { '@context': string; '@graph': Array<{ '@id'?: string }> };
    expect(graph['@context']).toBe('https://schema.org');
    const ids = graph['@graph'].map((node) => node['@id']).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('reports its own issues without throwing', () => {
    expect(Array.isArray(artifacts.issues)).toBe(true);
    expect(artifacts.issues.some((issue) => issue.severity === 'error')).toBe(false);
  });

  it('skips the graph nodes it was told to skip', () => {
    const bare = buildSeo({ site, organization: false, webSite: false });
    expect(bare.jsonLd).toBe('');
  });

  it('can skip validation', () => {
    expect(buildSeo({ site, validate: false }).issues).toEqual([]);
  });

  it('switches to an index past the URL limit', () => {
    const many = Array.from({ length: SITEMAP_MAX_URLS + 1 }, (_, index) => ({
      url: `/p/${index}`,
      title: `Page ${index}`,
      lastmod: '2026-01-01',
    }));
    const artifacts = buildSeo({ site, routes: many });
    expect(artifacts.sitemapIndex).toBeDefined();
    expect(artifacts.sitemap).toContain('<sitemapindex');
    expect(artifacts.robots).toContain('Sitemap: https://harborlane.example/sitemap-index.xml');
    expect(artifacts.files['sitemap-1.xml']).toBeDefined();
    expect(artifacts.files['sitemap-index.xml']).toBeDefined();
  });

  it('uses the home page head tags when no page is given', () => {
    const artifacts = buildSeo({ site, routes: [] });
    expect(artifacts.head.canonical).toBe('https://harborlane.example/');
    expect(artifacts.head.title).toBe(site.name);
  });

  it('normalizes a site URL with a trailing slash', () => {
    const artifacts = buildSeo({ site: { ...site, url: 'https://harborlane.example/' }, routes: [] });
    expect(artifacts.sitemap).not.toContain('https://harborlane.example//');
  });
});

describe('normalizeSiteUrl', () => {
  it('removes trailing slashes but keeps the scheme', () => {
    expect(normalizeSiteUrl('https://a.example///')).toBe('https://a.example');
    expect(normalizeSiteUrl(' https://a.example ')).toBe('https://a.example');
  });
});
