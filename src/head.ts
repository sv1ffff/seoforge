import type { HeadResult, MetaTag, PageMeta, RobotsMetaOptions, SiteInfo } from './types.js';
import { resolveUrl, toAlternatePairs, toIsoDate } from './url.js';
import { escapeHtml } from './xml.js';

export interface HeadBuildOptions {
  site: SiteInfo;
  page: PageMeta;
  robots?: RobotsMetaOptions;
}

function robotsContent(page: PageMeta, options: RobotsMetaOptions | undefined): string {
  const index = options?.index ?? !page.noindex;
  const follow = options?.follow ?? !page.nofollow;
  const parts = [index ? 'index' : 'noindex', follow ? 'follow' : 'nofollow'];
  const maxSnippet = options?.maxSnippet ?? -1;
  const maxImagePreview = options?.maxImagePreview ?? 'large';
  const maxVideoPreview = options?.maxVideoPreview ?? -1;
  parts.push(`max-snippet:${maxSnippet}`, `max-image-preview:${maxImagePreview}`, `max-video-preview:${maxVideoPreview}`);
  return parts.join(', ');
}

function ogLocale(locale: string | undefined): string | undefined {
  if (!locale) return undefined;
  return locale.replace('-', '_');
}

function meta(attribute: 'name' | 'property', key: string, content: string): MetaTag {
  return { tag: 'meta', [attribute]: key, content };
}

/**
 * Builds the head tags for one page: title, canonical, hreflang alternates,
 * Open Graph, Twitter card and a robots meta tag with the snippet limits set
 * so search engines can show a full preview.
 */
export function buildHead(options: HeadBuildOptions): HeadResult {
  const { site, page } = options;
  const canonical = resolveUrl(site.url, page.url);
  const locale = page.locale ?? site.locale;
  const type = page.type ?? 'website';

  const alternates: Record<string, string> = {};
  for (const pair of toAlternatePairs(page.alternates)) {
    alternates[pair.hreflang] = resolveUrl(site.url, pair.href);
  }

  const tags: MetaTag[] = [{ tag: 'title', content: page.title }];

  const description = page.description ?? site.description;
  if (description) tags.push(meta('name', 'description', description));

  tags.push({ tag: 'link', rel: 'canonical', href: canonical });
  for (const [hreflang, href] of Object.entries(alternates)) {
    tags.push({ tag: 'link', rel: 'alternate', hreflang, href });
  }

  const images = page.images ?? (site.image ? [{ url: site.image }] : []);

  tags.push(meta('property', 'og:type', type));
  tags.push(meta('property', 'og:site_name', site.name));
  tags.push(meta('property', 'og:title', page.title));
  if (description) tags.push(meta('property', 'og:description', description));
  tags.push(meta('property', 'og:url', canonical));
  const ogLocaleValue = ogLocale(locale);
  if (ogLocaleValue) tags.push(meta('property', 'og:locale', ogLocaleValue));
  const primaryLanguage = ogLocaleValue?.split('_')[0];
  for (const [hreflang] of Object.entries(alternates)) {
    const value = ogLocale(hreflang);
    if (!value || value === 'x_default') continue;
    if (value === ogLocaleValue) continue;
    // `en` alongside `en_US` is the same audience, not an alternate.
    if (primaryLanguage && value.split('_')[0] === primaryLanguage) continue;
    tags.push(meta('property', 'og:locale:alternate', value));
  }
  images.forEach((image, index) => {
    const url = resolveUrl(site.url, image.url);
    tags.push(meta('property', 'og:image', url));
    if (image.width) tags.push(meta('property', 'og:image:width', String(image.width)));
    if (image.height) tags.push(meta('property', 'og:image:height', String(image.height)));
    if (image.alt) tags.push(meta('property', 'og:image:alt', image.alt));
    if (index === 0 && image.width && image.height) {
      tags.push(meta('property', 'og:image:type', guessImageType(url)));
    }
  });

  if (type === 'article') {
    const published = toIsoDate(page.publishedTime);
    const modified = toIsoDate(page.modifiedTime);
    if (published) tags.push(meta('property', 'article:published_time', published));
    if (modified) tags.push(meta('property', 'article:modified_time', modified));
    if (page.author) tags.push(meta('property', 'article:author', page.author));
  }

  const card = images.length > 0 ? 'summary_large_image' : 'summary';
  tags.push(meta('name', 'twitter:card', card));
  if (site.twitter) {
    const handle = site.twitter.startsWith('@') ? site.twitter : `@${site.twitter}`;
    tags.push(meta('name', 'twitter:site', handle));
  }
  tags.push(meta('name', 'twitter:title', page.title));
  if (description) tags.push(meta('name', 'twitter:description', description));
  if (images[0]) {
    tags.push(meta('name', 'twitter:image', resolveUrl(site.url, images[0].url)));
    if (images[0].alt) tags.push(meta('name', 'twitter:image:alt', images[0].alt));
  }

  const robots = robotsContent(page, options.robots);
  tags.push(meta('name', 'robots', robots));

  return {
    tags,
    html: renderTags(tags),
    canonical,
    alternates,
    robots,
    title: page.title,
  };
}

function guessImageType(url: string): string {
  const clean = url.split('?')[0]?.toLowerCase() ?? '';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

/** Renders tags as HTML lines. */
export function renderTags(tags: MetaTag[]): string {
  return tags
    .map((tag) => {
      if (tag.tag === 'title') return `<title>${escapeHtml(tag.content ?? '')}</title>`;
      if (tag.tag === 'link') {
        const attributes = [`rel="${escapeHtml(tag.rel ?? '')}"`, `href="${escapeHtml(tag.href ?? '')}"`];
        if (tag.hreflang) attributes.push(`hreflang="${escapeHtml(tag.hreflang)}"`);
        return `<link ${attributes.join(' ')} />`;
      }
      const attribute = tag.property ? `property="${escapeHtml(tag.property)}"` : `name="${escapeHtml(tag.name ?? '')}"`;
      return `<meta ${attribute} content="${escapeHtml(tag.content ?? '')}" />`;
    })
    .join('\n');
}
