import { describe, expect, it } from 'vitest';
import { PRESETS, buildSeo, sitePreset } from '../src/index.js';
import { routes, site } from './fixtures.js';

describe('sitePreset', () => {
  const names = ['store', 'blog', 'saas', 'docs'] as const;

  it('covers the four kinds of site', () => {
    expect(Object.keys(PRESETS).sort()).toEqual([...names].sort());
    for (const name of names) expect(PRESETS[name].description.length).toBeGreaterThan(20);
  });

  it('builds a working config for each one', () => {
    for (const name of names) {
      const artifacts = buildSeo({ site, routes, ...sitePreset(name, site) });
      expect(artifacts.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
      expect(artifacts.sitemap).toContain('<loc>https://harborlane.example/shop</loc>');
      expect(artifacts.robots).toContain('Sitemap: https://harborlane.example/sitemap.xml');
      expect(artifacts.jsonLd).toContain('"@graph"');
    }
  });

  it('keeps a store out of the cart and the checkout', () => {
    const { robots } = sitePreset('store', site);
    expect(robots?.rules?.[0]?.disallow).toContain('/checkout');
    expect(robots?.ai).toBe('deny-training');
  });

  it('leaves the app out of a saas site', () => {
    const { robots } = sitePreset('saas', site);
    expect(robots?.rules?.[0]?.disallow).toContain('/dashboard');
  });

  it('lets the answer crawlers read documentation', () => {
    expect(sitePreset('docs', site).robots?.ai).toBe('allow-all');
  });

  it('adds a SoftwareApplication node for a saas site', () => {
    const artifacts = buildSeo({ site, routes, ...sitePreset('saas', site) });
    expect(artifacts.jsonLd).toContain('"SoftwareApplication"');
    expect(artifacts.jsonLd).toContain('"BusinessApplication"');
  });

  it('types a store as an OnlineStore', () => {
    const artifacts = buildSeo({ site, routes, ...sitePreset('store', site) });
    expect(artifacts.jsonLd).toContain('"OnlineStore"');
  });

  it('leaves the logo out when the site has none', () => {
    const bare = { name: 'Bare', url: 'https://bare.example' };
    for (const name of names) {
      expect(JSON.stringify(sitePreset(name, bare).graph)).not.toContain('logo');
    }
    const graph = sitePreset('blog', bare).graph ?? [];
    expect(JSON.stringify(graph)).not.toContain('logo');
    const withDescription = sitePreset('saas', { ...bare, description: 'A product.' }).graph ?? [];
    expect(JSON.stringify(withDescription)).toContain('A product.');
  });

  it('can be overridden by what comes after the spread', () => {
    const artifacts = buildSeo({
      site,
      routes,
      ...sitePreset('store', site),
      robots: { ai: 'allow-all', rules: [{ userAgent: '*', allow: ['/'] }] },
    });
    expect(artifacts.robots).not.toContain('Disallow: /checkout');
  });

  it('adds the sitemap defaults from the preset', () => {
    const artifacts = buildSeo({ site, routes, ...sitePreset('blog', site) });
    expect(artifacts.sitemap).toContain('<changefreq>monthly</changefreq>');
  });
});
