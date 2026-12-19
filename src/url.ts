import type { RouteAlternate } from './types.js';

/** Removes a trailing slash unless the path is just `/`. */
export function stripTrailingSlash(url: string): string {
  if (url.endsWith('/') && url.length > 1) return url.slice(0, -1);
  return url;
}

/** Ensures the URL ends with a slash. */
export function addTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

/**
 * Resolves a path or URL against the site origin. Absolute URLs are returned
 * as-is so a route can point at another host when it really needs to.
 */
export function resolveUrl(siteUrl: string, pathOrUrl: string): string {
  const trimmed = pathOrUrl.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  const base = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;
  const relative = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  try {
    return new URL(relative, base).toString();
  } catch {
    // A site URL that is not absolute is a validation finding, not a crash:
    // join the strings so the rest of the build still runs and reports it.
    return `${base}${relative}`;
  }
}

export function normalizeTrailingSlash(url: string, mode: 'preserve' | 'always' | 'never'): string {
  if (mode === 'preserve') return url;
  const match = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]+)([^?#]*)(.*)$/i.exec(url);
  if (!match) return url;
  const [, origin, pathname = '/', rest = ''] = match;
  if (mode === 'always') return `${origin}${addTrailingSlash(pathname)}${rest}`;
  return `${origin}${pathname === '/' ? '/' : stripTrailingSlash(pathname)}${rest}`;
}

/** Normalizes hreflang codes: `en_us` becomes `en-US`. `x-default` is left alone. */
export function normalizeHreflang(code: string): string {
  const value = code.trim();
  if (value.toLowerCase() === 'x-default') return 'x-default';
  const [language = '', region] = value.split(/[-_]/);
  if (!region) return language.toLowerCase();
  return `${language.toLowerCase()}-${region.toUpperCase()}`;
}

/** Accepts either the map form or the explicit pair list. */
export function toAlternatePairs(alternates: Record<string, string> | RouteAlternate[] | undefined): RouteAlternate[] {
  if (!alternates) return [];
  const pairs = Array.isArray(alternates)
    ? alternates
    : Object.entries(alternates).map(([hreflang, href]) => ({ hreflang, href }));
  return pairs.map((pair) => ({ hreflang: normalizeHreflang(pair.hreflang), href: pair.href }));
}

/**
 * Builds a self-referencing hreflang set from a locale map. The locale whose
 * path matches the page itself is included automatically when present.
 */
export function hreflangSet(siteUrl: string, paths: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [locale, path] of Object.entries(paths)) {
    out[normalizeHreflang(locale)] = resolveUrl(siteUrl, path);
  }
  return out;
}

/** W3C datetime string for `<lastmod>`. Invalid dates return undefined. */
export function toIsoDate(value: string | Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return value.toISOString();
  }
  const text = value.trim();
  if (!text) return undefined;
  // Keep a date-only value as-is: it is valid and less noisy than midnight UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function isAbsoluteUrl(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\/[^/]+/i.test(value);
}
