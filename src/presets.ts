import type { BuildSeoOptions, JsonLdNode, LlmsOptions, RobotsOptions, SitemapOptions } from './types.js';
import { organization, softwareApplication, webSite } from './jsonld/schema.js';

export type SitePresetName = 'store' | 'blog' | 'saas' | 'docs';

/** A starting point for a kind of site. Spread it, then override what differs. */
export interface SitePreset {
  name: SitePresetName;
  description: string;
  robots: RobotsOptions;
  sitemap: Omit<SitemapOptions, 'siteUrl' | 'routes'>;
  llms: LlmsOptions;
  /** Nodes for the graph, built from `site` at call time. */
  graph: (site: BuildSeoOptions['site']) => JsonLdNode[];
}

const COMMON_DISALLOW = ['/admin', '/api'];

export const PRESETS: Record<SitePresetName, SitePreset> = {
  store: {
    name: 'store',
    description: 'A shop: products, collections, carts and checkout pages that should stay out of the index.',
    robots: {
      ai: 'deny-training',
      rules: [
        {
          userAgent: '*',
          allow: ['/'],
          disallow: [...COMMON_DISALLOW, '/cart', '/checkout', '/account', '/search', '/*?sort=', '/*?filter='],
        },
      ],
    },
    sitemap: { defaultChangefreq: 'weekly', defaultPriority: 0.7 },
    llms: {},
    graph: (site) => [
      organization({ name: site.name, url: site.url, type: 'OnlineStore', ...(site.logo ? { logo: site.logo } : {}) }),
      webSite({ name: site.name, url: site.url }),
    ],
  },
  blog: {
    name: 'blog',
    description: 'Articles and archives: dates matter, tags and pagination do not belong in the sitemap.',
    robots: {
      ai: 'deny-training',
      rules: [{ userAgent: '*', allow: ['/'], disallow: [...COMMON_DISALLOW, '/tag/', '/page/', '/*?replytocom='] }],
    },
    sitemap: { defaultChangefreq: 'monthly', defaultPriority: 0.6 },
    llms: {},
    graph: (site) => [
      organization({ name: site.name, url: site.url, ...(site.logo ? { logo: site.logo } : {}) }),
      webSite({ name: site.name, url: site.url }),
    ],
  },
  saas: {
    name: 'saas',
    description: 'A product site: marketing pages indexed, the app itself and its query strings left out.',
    robots: {
      ai: 'deny-training',
      rules: [
        {
          userAgent: '*',
          allow: ['/'],
          disallow: [...COMMON_DISALLOW, '/app', '/dashboard', '/login', '/signup', '/*?utm_'],
        },
      ],
    },
    sitemap: { defaultChangefreq: 'monthly', defaultPriority: 0.8 },
    llms: {},
    graph: (site) => [
      organization({ name: site.name, url: site.url, ...(site.logo ? { logo: site.logo } : {}) }),
      webSite({ name: site.name, url: site.url }),
      softwareApplication({
        name: site.name,
        url: site.url,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        ...(site.description ? { description: site.description } : {}),
      }),
    ],
  },
  docs: {
    name: 'docs',
    description: 'Documentation: every page worth reading is worth indexing, and search pages are not.',
    robots: {
      ai: 'allow-all',
      rules: [{ userAgent: '*', allow: ['/'], disallow: [...COMMON_DISALLOW, '/search', '/*?q='] }],
    },
    sitemap: { defaultChangefreq: 'weekly', defaultPriority: 0.7 },
    llms: {},
    graph: (site) => [
      organization({ name: site.name, url: site.url, ...(site.logo ? { logo: site.logo } : {}) }),
      webSite({ name: site.name, url: site.url }),
    ],
  },
};

/**
 * Config defaults for a kind of site: robots rules, sitemap defaults and the
 * graph nodes that type usually wants. Spread it into `buildSeo`:
 *
 * ```ts
 * buildSeo({ site, routes, ...sitePreset('store') });
 * ```
 *
 * Anything you pass after the spread wins, so override `robots` wholesale when
 * the preset is close but not right.
 */
export function sitePreset(name: SitePresetName, site: BuildSeoOptions['site']): Partial<BuildSeoOptions> {
  const preset = PRESETS[name];
  return {
    robots: preset.robots,
    sitemap: preset.sitemap,
    llms: preset.llms,
    graph: preset.graph(site),
    organization: false,
    webSite: false,
  };
}
