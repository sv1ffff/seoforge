import { describe, expect, it } from 'vitest';
import {
  hreflangSet,
  isAbsoluteUrl,
  normalizeHreflang,
  normalizeTrailingSlash,
  resolveUrl,
  toAlternatePairs,
  toIsoDate,
} from '../src/url.js';

describe('resolveUrl', () => {
  it('joins a path onto the site origin', () => {
    expect(resolveUrl('https://example.com', '/shop')).toBe('https://example.com/shop');
    expect(resolveUrl('https://example.com', 'shop')).toBe('https://example.com/shop');
    expect(resolveUrl('https://example.com/', '/shop')).toBe('https://example.com/shop');
  });

  it('keeps an absolute URL from another host', () => {
    expect(resolveUrl('https://example.com', 'https://cdn.other.com/a.jpg')).toBe('https://cdn.other.com/a.jpg');
  });

  it('keeps query strings and fragments', () => {
    expect(resolveUrl('https://example.com', '/search?q=coffee#top')).toBe('https://example.com/search?q=coffee#top');
  });
});

describe('normalizeHreflang', () => {
  it('lowercases the language and uppercases the region', () => {
    expect(normalizeHreflang('EN')).toBe('en');
    expect(normalizeHreflang('en_us')).toBe('en-US');
    expect(normalizeHreflang('pt-br')).toBe('pt-BR');
  });

  it('normalizes x-default however it was typed', () => {
    expect(normalizeHreflang('X-Default')).toBe('x-default');
    expect(normalizeHreflang(' x-default ')).toBe('x-default');
  });
});

describe('hreflang pairs', () => {
  const paths = { en: '/pricing', ar: '/ar/pricing', 'x-default': '/pricing' };

  it('builds absolute URLs for every locale', () => {
    expect(hreflangSet('https://example.com', paths)).toEqual({
      en: 'https://example.com/pricing',
      ar: 'https://example.com/ar/pricing',
      'x-default': 'https://example.com/pricing',
    });
  });

  it('accepts the map form and the pair form identically', () => {
    const fromMap = toAlternatePairs(paths);
    const fromPairs = toAlternatePairs([
      { hreflang: 'en', href: '/pricing' },
      { hreflang: 'ar', href: '/ar/pricing' },
      { hreflang: 'x-default', href: '/pricing' },
    ]);
    expect(fromMap).toEqual(fromPairs);
  });

  it('normalizes codes while converting to pairs', () => {
    expect(toAlternatePairs({ EN_us: '/a' })).toEqual([{ hreflang: 'en-US', href: '/a' }]);
  });
});

describe('normalizeTrailingSlash', () => {
  it('preserves by default', () => {
    expect(normalizeTrailingSlash('https://example.com/a/', 'preserve')).toBe('https://example.com/a/');
  });

  it('adds or removes the slash without touching the query', () => {
    expect(normalizeTrailingSlash('https://example.com/a?b=1', 'always')).toBe('https://example.com/a/?b=1');
    expect(normalizeTrailingSlash('https://example.com/a/?b=1', 'never')).toBe('https://example.com/a?b=1');
  });

  it('never strips the root slash', () => {
    expect(normalizeTrailingSlash('https://example.com/', 'never')).toBe('https://example.com/');
  });
});

describe('toIsoDate', () => {
  it('keeps date-only strings as they are', () => {
    expect(toIsoDate('2026-12-18')).toBe('2026-12-18');
  });

  it('normalizes timestamps to UTC', () => {
    expect(toIsoDate('2026-12-18T09:30:00+02:00')).toBe('2026-12-18T07:30:00.000Z');
    expect(toIsoDate(new Date('2026-12-18T00:00:00Z'))).toBe('2026-12-18T00:00:00.000Z');
  });

  it('returns undefined for junk so it never reaches the XML', () => {
    expect(toIsoDate('last tuesday')).toBeUndefined();
    expect(toIsoDate(new Date('nope'))).toBeUndefined();
    expect(toIsoDate(undefined)).toBeUndefined();
  });
});

describe('isAbsoluteUrl', () => {
  it('tells relative from absolute', () => {
    expect(isAbsoluteUrl('https://example.com/a')).toBe(true);
    expect(isAbsoluteUrl('/a')).toBe(false);
    expect(isAbsoluteUrl('example.com')).toBe(false);
  });
});
