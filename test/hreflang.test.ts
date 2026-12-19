import { describe, expect, it } from 'vitest';
import { buildSeo, hreflangMatrix, localizedRoutes, validateSeo } from '../src/index.js';
import { site } from './fixtures.js';

describe('hreflangMatrix', () => {
  it('builds every locale plus x-default', () => {
    expect(hreflangMatrix({ locales: ['en', 'ar'], path: '/pricing' })).toEqual({
      en: '/pricing',
      ar: '/ar/pricing',
      'x-default': '/pricing',
    });
  });

  it('uses the home page path by default', () => {
    expect(hreflangMatrix({ locales: ['en', 'ar'] })).toEqual({ en: '/', ar: '/ar', 'x-default': '/' });
  });

  it('can prefix the default locale too', () => {
    expect(hreflangMatrix({ locales: ['en', 'ar'], path: '/pricing', prefixDefault: true })).toEqual({
      en: '/en/pricing',
      ar: '/ar/pricing',
      'x-default': '/en/pricing',
    });
  });

  it('honours an explicit default locale', () => {
    expect(hreflangMatrix({ locales: ['ar', 'en'], defaultLocale: 'en', path: '/pricing' })).toEqual({
      ar: '/ar/pricing',
      en: '/pricing',
      'x-default': '/pricing',
    });
  });

  it('returns an empty matrix when there are no locales', () => {
    expect(hreflangMatrix({ locales: [] })).toEqual({});
  });

  it('takes a custom href builder', () => {
    const matrix = hreflangMatrix({
      locales: ['en', 'ar'],
      path: '/pricing',
      href: (locale, path) => `https://harborlane.example/${locale}${path}`,
    });
    expect(matrix.en).toBe('https://harborlane.example/en/pricing');
    expect(matrix['x-default']).toBe('https://harborlane.example/en/pricing');
  });
});

describe('localizedRoutes', () => {
  const routes = localizedRoutes({
    paths: ['/', '/pricing'],
    locales: ['en', 'ar'],
    title: (path, locale) => `${locale}${path}`,
    description: (path, locale) => `${path} in ${locale}`,
    lastmod: '2026-12-18',
    section: 'Pages',
  });

  it('creates one route per locale and path', () => {
    expect(routes.map((route) => route.url)).toEqual(['/', '/ar', '/pricing', '/ar/pricing']);
  });

  it('gives every route the full matrix, including itself', () => {
    const pricing = routes.find((route) => route.url === '/ar/pricing');
    expect(pricing?.alternates).toEqual({ en: '/pricing', ar: '/ar/pricing', 'x-default': '/pricing' });
  });

  it('carries the title, description, lastmod and section through', () => {
    const home = routes[0]!;
    expect(home.title).toBe('en/');
    expect(home.description).toBe('/ in en');
    expect(home.lastmod).toBe('2026-12-18');
    expect(home.section).toBe('Pages');
    expect(home.priority).toBe(1);
  });

  it('defaults the title to the path and leaves description out when there is none', () => {
    const plain = localizedRoutes({ paths: ['/about'], locales: ['en'] });
    expect(plain[0]?.title).toBe('/about');
    expect(plain[0]?.description).toBeUndefined();
    expect(plain[0]?.priority).toBe(0.8);
  });

  it('takes custom href and priority builders', () => {
    const custom = localizedRoutes({
      paths: ['/pricing'],
      locales: ['en', 'ar'],
      href: (locale, path) => `https://harborlane.example/${locale}${path}`,
      priority: () => 0.5,
    });
    expect(custom[0]?.url).toBe('https://harborlane.example/en/pricing');
    expect(custom[0]?.priority).toBe(0.5);
  });

  it('produces a sitemap the validator accepts', () => {
    const artifacts = buildSeo({ site, routes });
    const errors = artifacts.issues.filter((issue) => issue.severity === 'error');
    expect(errors).toEqual([]);
    expect(artifacts.sitemap).toContain('hreflang="ar"');
    expect(artifacts.sitemap).toContain('https://harborlane.example/ar/pricing');
    expect(validateSeo({ site, routes })).toEqual([]);
  });
});
