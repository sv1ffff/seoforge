import type { BuildSeoOptions, PageMeta, RouteEntry, SeoArtifacts } from '../types.js';
import { buildSeo } from '../build.js';
import { resolveUrl } from '../url.js';

/** The subset of Next's `Metadata` this package fills in. */
export interface NextMetadata {
  metadataBase: URL;
  title: string;
  description?: string;
  alternates?: {
    canonical: string;
    languages?: Record<string, string>;
  };
  openGraph?: {
    type: 'website' | 'article' | 'profile' | 'book';
    url: string;
    siteName: string;
    title: string;
    description?: string;
    locale?: string;
    images?: Array<{ url: string; width?: number; height?: number; alt?: string }>;
  };
  twitter?: {
    card: 'summary' | 'summary_large_image';
    site?: string;
    title: string;
    description?: string;
    images?: string[];
  };
  robots?: {
    index: boolean;
    follow: boolean;
    googleBot: {
      index: boolean;
      follow: boolean;
      'max-snippet': number;
      'max-image-preview': 'none' | 'standard' | 'large';
      'max-video-preview': number;
    };
  };
}

/** One entry for `app/sitemap.ts`. */
export interface NextSitemapEntry {
  url: string;
  lastModified?: Date;
  changeFrequency?: string;
  priority?: number;
  alternates?: { languages: Record<string, string> };
}

export type RouteHandler = (request?: Request) => Response | Promise<Response>;

const cache = new WeakMap<object, SeoArtifacts>();

function artifactsFor(options: BuildSeoOptions): SeoArtifacts {
  const cached = cache.get(options);
  if (cached) return cached;
  const built = buildSeo(options);
  cache.set(options, built);
  return built;
}

function ogType(type: PageMeta['type'] | undefined): 'website' | 'article' | 'profile' | 'book' {
  if (type === 'article' || type === 'profile') return type;
  return 'website';
}

function textResponse(body: string, contentType: string): Response {
  return new Response(body, {
    headers: {
      'content-type': `${contentType}; charset=utf-8`,
      'cache-control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}

/**
 * Builds the `Metadata` object for `app/layout.tsx` or a page. Values are
 * absolute so they behave the same whether or not `metadataBase` is picked up.
 */
export function nextMetadata(options: BuildSeoOptions): NextMetadata {
  const artifacts = artifactsFor(options);
  const { head } = artifacts;
  const site = options.site;
  const images = (options.page?.images ?? (site.image ? [{ url: site.image }] : [])).map((image) => ({
    url: resolveUrl(site.url, image.url),
    ...(image.width ? { width: image.width } : {}),
    ...(image.height ? { height: image.height } : {}),
    ...(image.alt ? { alt: image.alt } : {}),
  }));

  const description = options.page?.description ?? site.description;
  const metadata: NextMetadata = {
    metadataBase: new URL(site.url),
    title: head.title,
    alternates: {
      canonical: head.canonical,
      ...(Object.keys(head.alternates).length > 0 ? { languages: head.alternates } : {}),
    },
    openGraph: {
      // Open Graph has no product type, so store pages present as websites.
      type: ogType(options.page?.type),
      url: head.canonical,
      siteName: site.name,
      title: head.title,
      ...(description ? { description } : {}),
      ...(site.locale ? { locale: site.locale.replace('-', '_') } : {}),
      ...(images.length > 0 ? { images } : {}),
    },
    twitter: {
      card: images.length > 0 ? 'summary_large_image' : 'summary',
      ...(site.twitter ? { site: site.twitter.startsWith('@') ? site.twitter : `@${site.twitter}` } : {}),
      title: head.title,
      ...(description ? { description } : {}),
      ...(images.length > 0 ? { images: images.map((image) => image.url) } : {}),
    },
    robots: {
      index: head.robots.includes('index') && !head.robots.startsWith('noindex'),
      follow: head.robots.includes('follow') && !head.robots.includes('nofollow'),
      googleBot: {
        index: !head.robots.startsWith('noindex'),
        follow: !head.robots.includes('nofollow'),
        'max-snippet': -1,
        'max-image-preview': 'large',
        'max-video-preview': -1,
      },
    },
  };
  if (description) metadata.description = description;
  return metadata;
}

/** Entries for `app/sitemap.ts`. */
export function nextSitemapEntries(options: BuildSeoOptions): NextSitemapEntry[] {
  const routes = (options.routes ?? []).filter((route) => !route.exclude);
  return routes.map((route: RouteEntry) => {
    const entry: NextSitemapEntry = { url: resolveUrl(options.site.url, route.url) };
    if (route.lastmod) {
      const date = route.lastmod instanceof Date ? route.lastmod : new Date(route.lastmod);
      if (!Number.isNaN(date.getTime())) entry.lastModified = date;
    }
    if (route.changefreq) entry.changeFrequency = route.changefreq;
    if (route.priority !== undefined) entry.priority = route.priority;
    if (route.alternates) {
      const languages: Record<string, string> = {};
      const pairs = Array.isArray(route.alternates)
        ? route.alternates
        : Object.entries(route.alternates).map(([hreflang, href]) => ({ hreflang, href }));
      for (const pair of pairs) languages[pair.hreflang] = resolveUrl(options.site.url, pair.href);
      entry.alternates = { languages };
    }
    return entry;
  });
}

/** `app/sitemap.xml/route.ts` */
export function sitemapHandler(options: BuildSeoOptions): RouteHandler {
  return () => textResponse(artifactsFor(options).sitemap, 'application/xml');
}

/** `app/robots.txt/route.ts` */
export function robotsHandler(options: BuildSeoOptions): RouteHandler {
  return () => textResponse(artifactsFor(options).robots, 'text/plain');
}

/** `app/llms.txt/route.ts` */
export function llmsTxtHandler(options: BuildSeoOptions): RouteHandler {
  return () => textResponse(artifactsFor(options).llmsTxt, 'text/plain');
}

/** `app/llms-full.txt/route.ts` */
export function llmsFullTxtHandler(options: BuildSeoOptions): RouteHandler {
  return () => textResponse(artifactsFor(options).llmsFullTxt, 'text/plain');
}

/** All four route handlers, ready to export from their `route.ts` files. */
export function nextRouteHandlers(options: BuildSeoOptions): {
  sitemap: RouteHandler;
  robots: RouteHandler;
  llmsTxt: RouteHandler;
  llmsFullTxt: RouteHandler;
} {
  return {
    sitemap: sitemapHandler(options),
    robots: robotsHandler(options),
    llmsTxt: llmsTxtHandler(options),
    llmsFullTxt: llmsFullTxtHandler(options),
  };
}

/** The JSON-LD script tag for a page, or an empty string when there is no graph. */
export function nextJsonLdScript(options: BuildSeoOptions): string {
  const { jsonLd } = artifactsFor(options);
  if (!jsonLd) return '';
  return `<script type="application/ld+json">${jsonLd}</script>`;
}
