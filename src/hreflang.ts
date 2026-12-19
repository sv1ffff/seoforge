import type { RouteEntry } from './types.js';

export interface HreflangMatrixOptions {
  /** Every locale the page is published in, e.g. `['en', 'ar']`. */
  locales: string[];
  /** The locale served at the unprefixed path. Defaults to the first one. */
  defaultLocale?: string;
  /** Path the matrix is for, e.g. `/pricing`. Default `/`. */
  path?: string;
  /** Build the href for a locale. Defaults to `/ar/pricing` style prefixes. */
  href?: (locale: string, path: string) => string;
  /** Put the default locale under its own prefix too, as `/en/pricing`. Default false. */
  prefixDefault?: boolean;
}

/**
 * The complete hreflang set for one page: an entry for every locale plus
 * `x-default`, which is what a visitor whose language you do not publish gets.
 *
 * ```ts
 * hreflangMatrix({ locales: ['en', 'ar'], path: '/pricing' });
 * // { en: '/pricing', ar: '/ar/pricing', 'x-default': '/pricing' }
 * ```
 */
function defaultHref(path: string, locale: string, defaultLocale: string | undefined, prefixDefault: boolean | undefined): string {
  if (locale === defaultLocale && !prefixDefault) return path;
  return `/${locale}${path === '/' ? '' : path}`;
}

export function hreflangMatrix(options: HreflangMatrixOptions): Record<string, string> {
  const { locales } = options;
  const path = options.path ?? '/';
  const defaultLocale = options.defaultLocale ?? locales[0];
  const href = (locale: string): string =>
    options.href ? options.href(locale, path) : defaultHref(path, locale, defaultLocale, options.prefixDefault);

  const matrix: Record<string, string> = {};
  for (const locale of locales) matrix[locale] = href(locale);
  if (defaultLocale) matrix['x-default'] = href(defaultLocale);
  return matrix;
}

export interface LocalizedRoutesOptions extends HreflangMatrixOptions {
  /** Paths to publish in every locale. */
  paths: string[];
  /** Title for a page. Defaults to the path. */
  title?: (path: string, locale: string) => string;
  /** Description for a page. */
  description?: (path: string, locale: string) => string;
  /** `lastmod` for every generated route. */
  lastmod?: string | Date;
  /** Section heading used by llms.txt. */
  section?: string;
  /** Per-route priority. Defaults to 0.8, or 1 for the home page of the default locale. */
  priority?: (path: string, locale: string) => number;
}

/**
 * One route per locale and path, each carrying the full hreflang matrix, so the
 * alternates always point at pages that exist in the same list.
 *
 * ```ts
 * const routes = localizedRoutes({ paths: ['/', '/pricing'], locales: ['en', 'ar'], title: (path, locale) => ... });
 * ```
 */
export function localizedRoutes(options: LocalizedRoutesOptions): RouteEntry[] {
  const { paths, locales } = options;
  const defaultLocale = options.defaultLocale ?? locales[0];

  return paths.flatMap((path) =>
    locales.map((locale): RouteEntry => {
      const route: RouteEntry = {
        url: options.href ? options.href(locale, path) : defaultHref(path, locale, defaultLocale, options.prefixDefault),
        title: options.title ? options.title(path, locale) : path,
        alternates: hreflangMatrix({ ...options, path }),
        priority: options.priority ? options.priority(path, locale) : path === '/' && locale === defaultLocale ? 1 : 0.8,
      };
      const description = options.description?.(path, locale);
      if (description) route.description = description;
      if (options.lastmod) route.lastmod = options.lastmod;
      if (options.section) route.section = options.section;
      return route;
    }),
  );
}
