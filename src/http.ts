import type { BuildSeoOptions, SeoArtifacts } from './types.js';
import { buildSeo } from './build.js';

export type SeoRouteHandler = (request?: Request) => Response | Promise<Response>;

export interface SeoHandlers {
  sitemap: SeoRouteHandler;
  robots: SeoRouteHandler;
  llmsTxt: SeoRouteHandler;
  llmsFullTxt: SeoRouteHandler;
  /** The JSON-LD script tag for the configured page. */
  jsonLdScript: () => string;
}

const cache = new WeakMap<object, SeoArtifacts>();

/** Builds the artifacts once per config object and reuses them. */
export function artifactsFor(options: BuildSeoOptions): SeoArtifacts {
  const cached = cache.get(options);
  if (cached) return cached;
  const built = buildSeo(options);
  cache.set(options, built);
  return built;
}

/** A plain `Response` with a sensible cache header. */
export function buildResponse(body: string, contentType: string): Response {
  return new Response(body, {
    headers: {
      'content-type': `${contentType}; charset=utf-8`,
      'cache-control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}

/**
 * Route handlers that work anywhere a `Request` becomes a `Response`:
 * SvelteKit `+server.ts`, Astro endpoints, Remix resource routes, Cloudflare
 * Workers, Deno and Bun.
 *
 * ```ts
 * // src/routes/sitemap.xml/+server.ts
 * import { createSeoHandlers } from 'seoforge/http';
 * const seo = createSeoHandlers(config);
 * export const GET = seo.sitemap;
 * ```
 */
export function createSeoHandlers(options: BuildSeoOptions): SeoHandlers {
  const get = () => artifactsFor(options);

  return {
    sitemap: () => buildResponse(get().sitemap, 'application/xml'),
    robots: () => buildResponse(get().robots, 'text/plain'),
    llmsTxt: () => buildResponse(get().llmsTxt, 'text/plain'),
    llmsFullTxt: () => buildResponse(get().llmsFullTxt, 'text/plain'),
    jsonLdScript: () => {
      const { jsonLd } = get();
      return jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : '';
    },
  };
}
