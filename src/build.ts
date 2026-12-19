import type { BuildSeoOptions, JsonLdNode, SeoArtifacts, SiteInfo } from './types.js';
import { buildSitemapFiles } from './sitemap.js';
import { buildRobotsWithMeta } from './robots.js';
import { buildLlmsFullTxt, buildLlmsTxt } from './llms.js';
import { aiPolicySummary } from './ai-crawlers.js';
import { buildHead } from './head.js';
import { jsonLdGraph, serializeJsonLd } from './jsonld/graph.js';
import { organization, webSite } from './jsonld/schema.js';
import { validateSeo } from './validate.js';
import { validateJsonLd } from './jsonld/validate.js';
import { resolveUrl } from './url.js';

/** Strips the trailing slash so joins behave predictably. */
export function normalizeSiteUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function siteGraphNodes(site: SiteInfo, options: BuildSeoOptions): JsonLdNode[] {
  const nodes: JsonLdNode[] = [];

  if (options.organization !== false) {
    nodes.push(
      organization(
        options.organization ?? {
          name: site.name,
          url: site.url,
          ...(site.logo ? { logo: site.logo } : {}),
          ...(site.description ? { description: site.description } : {}),
          ...(site.sameAs ? { sameAs: site.sameAs } : {}),
          ...(site.email ? { email: site.email } : {}),
          ...(site.phone ? { telephone: site.phone } : {}),
          ...(site.address ? { address: site.address } : {}),
        },
      ),
    );
  }

  if (options.webSite !== false) {
    nodes.push(
      webSite(
        options.webSite ?? {
          name: site.name,
          url: site.url,
          ...(site.description ? { description: site.description } : {}),
          ...(site.locale ? { inLanguage: site.locale } : {}),
        },
      ),
    );
  }

  nodes.push(...(options.graph ?? []));
  return nodes;
}

/**
 * Builds every SEO, GEO and AEO artifact for a site in one call: the sitemap
 * (or index), robots.txt, llms.txt, llms-full.txt, a JSON-LD graph and the head
 * tags for one page. Nothing touches the filesystem, so it works the same in a
 * build script, a route handler or an edge function.
 */
export function buildSeo(options: BuildSeoOptions): SeoArtifacts {
  const site: SiteInfo = { ...options.site, url: normalizeSiteUrl(options.site.url) };
  const routes = options.routes ?? [];

  const sitemapSet = buildSitemapFiles({ siteUrl: site.url, routes, ...options.sitemap });
  const sitemapUrl = resolveUrl(site.url, `/${sitemapSet.entry}`);

  const robotsResult = buildRobotsWithMeta({
    ...options.robots,
    siteUrl: site.url,
    sitemaps: options.robots?.sitemaps ?? [sitemapUrl],
  });

  const crawlerPolicy = options.llms?.crawlerPolicy ? aiPolicySummary(options.robots?.ai) : undefined;
  const llmsTxt = buildLlmsTxt({ site, routes, llms: options.llms, ...(crawlerPolicy ? { crawlerPolicy } : {}) });
  const llmsFullTxt = buildLlmsFullTxt({ site, routes, llms: options.llms, ...(crawlerPolicy ? { crawlerPolicy } : {}) });

  const nodes = siteGraphNodes(site, options);
  const graph = nodes.length > 0 ? jsonLdGraph(nodes) : undefined;
  const jsonLd = graph ? serializeJsonLd(graph) : '';

  const page = options.page ?? {
    url: '/',
    title: site.name,
    ...(site.description ? { description: site.description } : {}),
    ...(site.image ? { images: [{ url: site.image }] } : {}),
  };
  const head = buildHead({ site, page, robots: options.robotsMeta });

  const files: Record<string, string> = {
    ...sitemapSet.files,
    'robots.txt': robotsResult.text,
    'llms.txt': llmsTxt,
    'llms-full.txt': llmsFullTxt,
  };

  const sitemap = sitemapSet.content;
  const sitemapIndex = sitemapSet.entry !== 'sitemap.xml' ? sitemap : undefined;

  const artifacts: SeoArtifacts = {
    sitemap,
    ...(sitemapIndex ? { sitemapIndex } : {}),
    robots: robotsResult.text,
    llmsTxt,
    llmsFullTxt,
    jsonLd,
    head,
    files,
    issues: [],
  };

  if (options.validate !== false) {
    artifacts.issues = validateSeo({ site, routes, artifacts, jsonLd: jsonLd || undefined });
  }

  if (options.jsonLdChecks) {
    artifacts.issues = [...artifacts.issues, ...validateJsonLd(graph ?? [])];
  }

  return artifacts;
}
