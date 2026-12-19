import type { BuildSeoOptions, RobotsGroup, RouteEntry } from './types.js';

export type MigrationSource = 'next-sitemap' | 'next-seo' | 'unknown';

export interface MigrationResult {
  source: MigrationSource;
  config: BuildSeoOptions;
  /** Fields that were carried over. */
  mapped: string[];
  /** Things the file sets that have no equivalent here. */
  unmapped: string[];
}

function strings(source: string, key: string): string[] {
  const pattern = new RegExp(`\\b${key}\\s*:\\s*(?:\\[([^\\]]*)\\]|['"\`]([^'"\`]+)['"\`])`, 'g');
  const found: string[] = [];
  for (const match of source.matchAll(pattern)) {
    const list = match[1];
    if (list) {
      for (const entry of list.matchAll(/['"`]([^'"`]+)['"`]/g)) found.push(entry[1]!);
    } else if (match[2]) {
      found.push(match[2]);
    }
  }
  return found;
}

function number(source: string, key: string): number | undefined {
  const match = new RegExp(`\\b${key}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`).exec(source);
  return match ? Number(match[1]) : undefined;
}

function boolean(source: string, key: string): boolean | undefined {
  const match = new RegExp(`\\b${key}\\s*:\\s*(true|false)`).exec(source);
  return match ? match[1] === 'true' : undefined;
}

/** Which tool wrote this config file. */
export function detectMigrationSource(fileName: string, source: string): MigrationSource {
  if (/next-sitemap|generateRobotsTxt|sitemapSize|additionalSitemaps/.test(`${fileName}\n${source}`)) return 'next-sitemap';
  if (/next-seo|defaultSeo|openGraph|additionalLinkTags/.test(`${fileName}\n${source}`)) return 'next-seo';
  return 'unknown';
}

function baseConfig(url: string | undefined, name: string | undefined, description: string | undefined): BuildSeoOptions {
  const site: BuildSeoOptions['site'] = { name: name ?? 'My site', url: url ?? 'https://example.com' };
  if (description) site.description = description;
  return { site, routes: [] };
}

/** Reads a `next-sitemap.config.js` and turns it into a seoforge config. */
export function migrateFromNextSitemap(source: string): MigrationResult {
  const mapped: string[] = [];
  const unmapped: string[] = [];
  const config = baseConfig(strings(source, 'siteUrl')[0], undefined, undefined);
  if (strings(source, 'siteUrl').length > 0) mapped.push('siteUrl -> site.url');

  const exclude = strings(source, 'exclude');
  if (exclude.length > 0) {
    mapped.push('exclude -> robots disallow');
    const rules: RobotsGroup[] = [{ userAgent: '*', allow: ['/'], disallow: exclude }];
    config.robots = { rules };
  }

  const changefreq = strings(source, 'changefreq')[0];
  const priority = number(source, 'priority');
  if (changefreq || priority !== undefined) {
    mapped.push('changefreq/priority -> sitemap defaults');
    config.sitemap = {
      ...(changefreq ? { defaultChangefreq: changefreq as NonNullable<BuildSeoOptions['sitemap']>['defaultChangefreq'] } : {}),
      ...(priority !== undefined ? { defaultPriority: priority } : {}),
    };
  }

  const generateRobotsTxt = boolean(source, 'generateRobotsTxt');
  if (generateRobotsTxt === true) mapped.push('generateRobotsTxt -> robots.txt is always written');
  if (number(source, 'sitemapSize') !== undefined) unmapped.push('sitemapSize: seoforge splits at 50,000 URLs on its own');
  if (strings(source, 'additionalPaths').length > 0) unmapped.push('additionalPaths: list those routes in routes instead');
  if (/robotsTxtOptions/.test(source)) unmapped.push('robotsTxtOptions: use robots.rules and robots.ai');
  if (strings(source, 'outDir').length > 0) unmapped.push('outDir: pass --out to the build command');

  return { source: 'next-sitemap', config, mapped, unmapped };
}

/** Reads a `next-seo.config.js` and turns it into a seoforge config. */
export function migrateFromNextSeo(source: string): MigrationResult {
  const mapped: string[] = [];
  const unmapped: string[] = [];

  const title = strings(source, 'title')[0];
  const description = strings(source, 'description')[0];
  const siteName = strings(source, 'site_name')[0] ?? strings(source, 'siteName')[0];
  const url = strings(source, 'url')[0] ?? strings(source, 'canonical')[0];
  const config = baseConfig(url, siteName ?? title, description);
  if (title || description || url || siteName) mapped.push('title/description/url -> site and page');

  const images = strings(source, 'images');
  if (images.length > 0) {
    mapped.push('openGraph.images -> site.image');
    config.site.image = images[0];
  }

  const twitter = strings(source, 'handle')[0];
  if (twitter) {
    mapped.push('twitter.handle -> site.twitter');
    config.site.twitter = twitter;
  }

  if (/additionalLinkTags/.test(source)) unmapped.push('additionalLinkTags: canonical and hreflang come from buildHead now');
  if (/themeColor|openGraph\.type|cardType/.test(source)) unmapped.push('themeColor and card type: set them on page and robotsMeta');
  if (/dangerouslySetAllPagesToNoIndex/.test(source)) unmapped.push('dangerouslySetAllPagesToNoIndex: use route.noindex');

  return { source: 'next-seo', config, mapped, unmapped };
}

/** Picks the right converter from the file name and contents. */
export function migrateConfig(fileName: string, source: string): MigrationResult {
  const detected = detectMigrationSource(fileName, source);
  if (detected === 'next-sitemap') return migrateFromNextSitemap(source);
  if (detected === 'next-seo') return migrateFromNextSeo(source);
  return { source: 'unknown', config: baseConfig(undefined, undefined, undefined), mapped: [], unmapped: [] };
}

/** The config as the file a user edits, with the route list left for them. */
export function renderMigratedConfig(result: MigrationResult): string {
  const { site, robots, sitemap } = result.config;
  const lines = [
    '// Generated by `seoforge migrate`. Add your routes, then run:',
    '//   npx seoforge build',
    'export default {',
    '  site: {',
    `    name: ${JSON.stringify(site.name)},`,
    `    url: ${JSON.stringify(site.url)},`,
    ...(site.description ? [`    description: ${JSON.stringify(site.description)},`] : []),
    ...(site.image ? [`    image: ${JSON.stringify(site.image)},`] : []),
    ...(site.twitter ? [`    twitter: ${JSON.stringify(site.twitter)},`] : []),
    '  },',
    '  routes: [],',
  ];

  if (robots) lines.push(`  robots: ${JSON.stringify(robots, null, 2).replace(/\n/g, '\n  ')},`);
  if (sitemap) lines.push(`  sitemap: ${JSON.stringify(sitemap, null, 2).replace(/\n/g, '\n  ')},`);
  lines.push('};', '');
  return lines.join('\n');
}

/** The routes a migrated config still needs, in plain words. */
export function migrationNotes(result: MigrationResult): string[] {
  const notes: string[] = [];
  for (const field of result.mapped) notes.push(`mapped: ${field}`);
  for (const field of result.unmapped) notes.push(`not mapped: ${field}`);
  if (result.config.routes?.length === 0) notes.push('routes: add the pages you want indexed, they drive the sitemap and llms.txt');
  return notes;
}

export type { RouteEntry };
