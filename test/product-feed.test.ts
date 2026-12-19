import { describe, expect, it } from 'vitest';
import { buildProductFeed, currencyFromLocale, formatPrice, type ProductFeedItem } from '../src/index.js';
import { site } from './fixtures.js';

const items: ProductFeedItem[] = [
  {
    id: 'GUJI-250',
    title: 'Ethiopia Guji, 250g',
    description: 'Washed heirloom lots, roasted for filter.',
    link: '/shop/ethiopia-guji',
    imageLink: '/images/guji.jpg',
    additionalImages: ['/images/guji-2.jpg'],
    price: 18,
    availability: 'in stock' as const,
    brand: 'Harbor Lane',
    gtin: '0123456789012',
    mpn: 'GUJI-250',
    googleProductCategory: 'Food, Beverages & Tobacco > Beverages > Coffee',
    productType: 'Coffee > Single origin',
    shipping: { country: 'US', price: 6, service: 'Standard' },
  },
  {
    id: 'MUG-1',
    title: 'Stoneware mug & "gift" set',
    description: 'A mug <and> a bag.',
    link: 'https://harborlane.example/shop/mug',
    imageLink: '/images/mug.jpg',
    price: '24.50',
    currency: 'USD',
    availability: 'out of stock',
    salePrice: 19.5,
    condition: 'new' as const,
  },
];

describe('buildProductFeed', () => {
  const xml = buildProductFeed({ site, items });

  it('is an rss feed with the google namespace', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">');
    expect(xml).toContain('<title>Harbor Lane Coffee</title>');
    expect(xml).toContain('rel="self"');
  });

  it('writes one item per product with the required fields', () => {
    expect(xml.match(/<item>/g)).toHaveLength(2);
    expect(xml).toContain('<g:id>GUJI-250</g:id>');
    expect(xml).toContain('<link>https://harborlane.example/shop/ethiopia-guji</link>');
    expect(xml).toContain('<g:image_link>https://harborlane.example/images/guji.jpg</g:image_link>');
    expect(xml).toContain('<g:additional_image_link>https://harborlane.example/images/guji-2.jpg</g:additional_image_link>');
    expect(xml).toContain('<g:price>18.00 USD</g:price>');
    expect(xml).toContain('<g:availability>in stock</g:availability>');
  });

  it('takes the optional fields when they are there', () => {
    expect(xml).toContain('<g:brand>Harbor Lane</g:brand>');
    expect(xml).toContain('<g:gtin>0123456789012</g:gtin>');
    expect(xml).toContain('<g:mpn>GUJI-250</g:mpn>');
    expect(xml).toContain('<g:google_product_category>Food, Beverages &amp; Tobacco');
    expect(xml).toContain('<g:product_type>Coffee &gt; Single origin</g:product_type>');
    expect(xml).toContain('<g:shipping>');
    expect(xml).toContain('<g:service>Standard</g:service>');
  });

  it('normalises a schema.org availability and a sale price', () => {
    expect(xml).toContain('<g:availability>out of stock</g:availability>');
    expect(xml).toContain('<g:sale_price>19.50 USD</g:sale_price>');
  });

  it('escapes what comes from the shop', () => {
    expect(xml).toContain('Stoneware mug &amp; &quot;gift&quot; set');
    expect(xml).toContain('A mug &lt;and&gt; a bag.');
  });

  it('keeps an absolute link absolute and defaults the condition', () => {
    expect(xml).toContain('<link>https://harborlane.example/shop/mug</link>');
    expect(xml).toContain('<g:condition>new</g:condition>');
  });

  it('works with an empty shop', () => {
    const empty = buildProductFeed({ site, items: [] });
    expect(empty).toContain('<channel>');
    expect(empty).not.toContain('<item>');
  });

  it('takes a title, a description and a feed url', () => {
    const custom = buildProductFeed({ site, items: [], title: 'Harbor Lane products', description: 'Everything we sell.', feedUrl: 'https://harborlane.example/feed/products.xml' });
    expect(custom).toContain('<title>Harbor Lane products</title>');
    expect(custom).toContain('Everything we sell.');
    expect(custom).toContain('https://harborlane.example/feed/products.xml');
  });
});

describe('product feed edges', () => {
  it('defaults the availability and takes a schema.org style value', () => {
    const xml = buildProductFeed({
      site,
      items: [
        { id: 'A', title: 'A', description: 'A', link: '/a', imageLink: '/a.jpg', price: 1 },
        { id: 'B', title: 'B', description: 'B', link: '/b', imageLink: '/b.jpg', price: 1, availability: 'InStock' as unknown as 'in stock' },
        { id: 'C', title: 'C', description: 'C', link: '/c', imageLink: '/c.jpg', price: 1, availability: 'Backorder' as unknown as 'backorder' },
      ],
    });
    expect(xml.match(/<g:availability>in stock<\/g:availability>/g)).toHaveLength(2);
    expect(xml).toContain('<g:availability>backorder</g:availability>');
  });

  it('passes an availability it does not recognise straight through, and a sale price without a currency', () => {
    const xml = buildProductFeed({
      site,
      items: [
        {
          id: 'A',
          title: 'A',
          description: 'A',
          link: '/a',
          imageLink: '/a.jpg',
          price: 20,
          availability: 'made to order' as unknown as 'in stock',
          salePrice: 15,
        },
      ],
    });
    expect(xml).toContain('<g:availability>made to order</g:availability>');
    expect(xml).toContain('<g:sale_price>15.00 USD</g:sale_price>');
  });

  it('falls back to the site description, then the site name, then USD', () => {
    const noDescription = buildProductFeed({ site: { name: 'Bare', url: 'https://bare.example' }, items: [] });
    expect(noDescription).toContain('<description>Bare</description>');
    const bare = buildProductFeed({ site: { name: 'Bare', url: 'https://bare.example' }, items: [{ id: 'A', title: 'A', description: 'A', link: '/a', imageLink: '/a.jpg', price: 3 }] });
    expect(bare).toContain('<g:price>3.00 USD</g:price>');
  });

  it('uses the locale currency and a shipping line without a service', () => {
    const xml = buildProductFeed({
      site: { name: 'Bare', url: 'https://bare.example', locale: 'ar-EG' },
      items: [{ id: 'A', title: 'A', description: 'A', link: '/a', imageLink: '/a.jpg', price: 10, shipping: { country: 'EG', price: 50 } }],
    });
    expect(xml).toContain('<g:price>10.00 EGP</g:price>');
    expect(xml).toContain('<g:price>50.00 EGP</g:price>');
    expect(xml).not.toContain('<g:service>');
  });
});

describe('formatPrice and currencyFromLocale', () => {
  it('always writes two decimals and the currency', () => {
    expect(formatPrice(18, 'USD')).toBe('18.00 USD');
    expect(formatPrice('24.5', 'EGP')).toBe('24.50 EGP');
    expect(formatPrice('free', 'USD')).toBe('free USD');
  });

  it('reads a currency from the locale, when it can', () => {
    expect(currencyFromLocale('en-US')).toBe('USD');
    expect(currencyFromLocale('ar_EG')).toBe('EGP');
    expect(currencyFromLocale('de-DE')).toBe('EUR');
    expect(currencyFromLocale('en')).toBeUndefined();
    expect(currencyFromLocale(undefined)).toBeUndefined();
    expect(currencyFromLocale('en-NZ')).toBeUndefined();
  });
});
