import type { SiteInfo } from './types.js';
import { escapeXml } from './xml.js';
import { resolveUrl } from './url.js';

export type Availability = 'in stock' | 'out of stock' | 'preorder' | 'backorder';

export interface ProductShipping {
  country: string;
  price: number | string;
  service?: string;
}

export interface ProductFeedItem {
  /** Stable id: the SKU, or the product URL. */
  id: string;
  title: string;
  description: string;
  /** Product page. A path is resolved against the site URL. */
  link: string;
  /** Main image. A path is resolved against the site URL. */
  imageLink: string;
  additionalImages?: string[];
  price: number | string;
  currency?: string;
  /** Defaults to `in stock`. */
  availability?: Availability;
  brand?: string;
  gtin?: string;
  mpn?: string;
  condition?: 'new' | 'used' | 'refurbished';
  googleProductCategory?: string;
  productType?: string;
  salePrice?: number | string;
  shipping?: ProductShipping;
}

export interface ProductFeedOptions {
  site: SiteInfo;
  items: ProductFeedItem[];
  /** Channel title. Defaults to the site name. */
  title?: string;
  /** Channel description. Defaults to the site description. */
  description?: string;
  /** Feed URL, for the atom self link. Defaults to `<site>/product-feed.xml`. */
  feedUrl?: string;
}

const SCHEMA_AVAILABILITY: Record<string, Availability> = {
  instock: 'in stock',
  outofstock: 'out of stock',
  preorder: 'preorder',
  backorder: 'backorder',
};

function availabilityOf(value: Availability | string | undefined): Availability {
  if (!value) return 'in stock';
  return SCHEMA_AVAILABILITY[value.toLowerCase().replace(/[\s_-]/g, '')] ?? (value as Availability);
}

/** Google wants the price and the currency in one field: `12.50 USD`. */
export function formatPrice(price: number | string, currency: string): string {
  const amount = typeof price === 'number' ? price : Number(price);
  const fixed = Number.isFinite(amount) ? amount.toFixed(2) : String(price);
  return `${fixed} ${currency}`;
}

/**
 * A product feed for Google Merchant Center: RSS 2.0 with the `g:` namespace,
 * built from the same product list that fills your sitemap and JSON-LD.
 *
 * ```ts
 * const xml = buildProductFeed({ site, items: products });
 * // write it to public/product-feed.xml and submit that URL in Merchant Center
 * ```
 */
export function buildProductFeed(options: ProductFeedOptions): string {
  const { site, items } = options;
  const currency = items[0]?.currency ?? currencyFromLocale(site.locale) ?? 'USD';
  const feedUrl = options.feedUrl ?? resolveUrl(site.url, '/product-feed.xml');
  const description = options.description ?? site.description ?? site.name;

  const entries = items
    .map((item) => {
      const lines = [
        `    <item>`,
        `      <g:id>${escapeXml(item.id)}</g:id>`,
        `      <title>${escapeXml(item.title)}</title>`,
        `      <description>${escapeXml(item.description)}</description>`,
        `      <link>${escapeXml(resolveUrl(site.url, item.link))}</link>`,
        `      <g:image_link>${escapeXml(resolveUrl(site.url, item.imageLink))}</g:image_link>`,
      ];

      for (const image of item.additionalImages ?? []) {
        lines.push(`      <g:additional_image_link>${escapeXml(resolveUrl(site.url, image))}</g:additional_image_link>`);
      }

      lines.push(`      <g:availability>${escapeXml(availabilityOf(item.availability))}</g:availability>`);
      lines.push(`      <g:price>${escapeXml(formatPrice(item.price, item.currency ?? currency))}</g:price>`);
      if (item.salePrice !== undefined) {
        lines.push(`      <g:sale_price>${escapeXml(formatPrice(item.salePrice, item.currency ?? currency))}</g:sale_price>`);
      }
      if (item.brand) lines.push(`      <g:brand>${escapeXml(item.brand)}</g:brand>`);
      if (item.gtin) lines.push(`      <g:gtin>${escapeXml(item.gtin)}</g:gtin>`);
      if (item.mpn) lines.push(`      <g:mpn>${escapeXml(item.mpn)}</g:mpn>`);
      lines.push(`      <g:condition>${escapeXml(item.condition ?? 'new')}</g:condition>`);
      if (item.googleProductCategory) {
        lines.push(`      <g:google_product_category>${escapeXml(item.googleProductCategory)}</g:google_product_category>`);
      }
      if (item.productType) lines.push(`      <g:product_type>${escapeXml(item.productType)}</g:product_type>`);
      if (item.shipping) {
        lines.push(
          `      <g:shipping>`,
          `        <g:country>${escapeXml(item.shipping.country)}</g:country>`,
          `        <g:price>${escapeXml(formatPrice(item.shipping.price, item.currency ?? currency))}</g:price>`,
          ...(item.shipping.service ? [`        <g:service>${escapeXml(item.shipping.service)}</g:service>`] : []),
          `      </g:shipping>`,
        );
      }
      lines.push(`    </item>`);
      return lines.join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(options.title ?? site.name)}</title>
    <link>${escapeXml(site.url)}</link>
    <description>${escapeXml(description)}</description>
    <atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${entries}
  </channel>
</rss>
`;
}

/** A currency for a locale, for the feeds that do not set one per item. */
export function currencyFromLocale(locale: string | undefined): string | undefined {
  if (!locale) return undefined;
  const region = locale.split(/[-_]/)[1]?.toUpperCase();
  return region ? REGION_CURRENCY[region] : undefined;
}

const REGION_CURRENCY: Record<string, string> = {
  US: 'USD',
  GB: 'GBP',
  EG: 'EGP',
  AE: 'AED',
  SA: 'SAR',
  DE: 'EUR',
  FR: 'EUR',
  ES: 'EUR',
  IT: 'EUR',
  NL: 'EUR',
  IE: 'EUR',
  PT: 'EUR',
  CA: 'CAD',
  AU: 'AUD',
  IN: 'INR',
  JP: 'JPY',
  BR: 'BRL',
  TR: 'TRY',
};
