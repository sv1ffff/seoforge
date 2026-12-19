import { describe, expect, it } from 'vitest';
import { buildHead } from '../src/head.js';
import { site } from './fixtures.js';

const page = {
  url: '/shop',
  title: 'Shop coffee | Harbor Lane Coffee',
  description: 'Single origin bags, blends and subscriptions, roasted to order.',
  images: [{ url: '/images/shop-hero.jpg', width: 1200, height: 630, alt: 'Coffee bags on a shelf' }],
  alternates: { en: '/shop', ar: '/ar/shop', 'x-default': '/shop' },
};

describe('buildHead', () => {
  it('matches the expected tags', () => {
    expect(buildHead({ site, page })).toMatchSnapshot();
  });

  it('makes the canonical absolute', () => {
    expect(buildHead({ site, page }).canonical).toBe('https://harborlane.example/shop');
  });

  it('always renders a self-referencing hreflang', () => {
    const { alternates } = buildHead({ site, page });
    expect(alternates.en).toBe('https://harborlane.example/shop');
    expect(Object.values(alternates)).toContain('https://harborlane.example/shop');
  });

  it('sets the snippet and preview limits in the robots tag', () => {
    const head = buildHead({ site, page });
    expect(head.robots).toBe('index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1');
    expect(head.html).toContain('<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />');
  });

  it('honours noindex and nofollow', () => {
    const head = buildHead({ site, page: { url: '/thanks', title: 'Thanks', noindex: true, nofollow: true } });
    expect(head.robots.startsWith('noindex, nofollow')).toBe(true);
  });

  it('honours explicit robots options over page flags', () => {
    const head = buildHead({
      site,
      page: { url: '/a', title: 'A' },
      robots: { maxSnippet: 0, maxImagePreview: 'none', maxVideoPreview: 0 },
    });
    expect(head.robots).toContain('max-snippet:0');
    expect(head.robots).toContain('max-image-preview:none');
  });

  it('falls back to the site image and card when a page has none', () => {
    const head = buildHead({ site, page: { url: '/a', title: 'A' } });
    expect(head.html).toContain('og:image" content="https://harborlane.example/images/og-default.jpg"');
    expect(head.html).toContain('twitter:card" content="summary_large_image"');
  });

  it('uses a summary card when there is no image at all', () => {
    const { image: _image, ...bare } = site;
    const head = buildHead({ site: bare, page: { url: '/a', title: 'A' } });
    expect(head.html).toContain('twitter:card" content="summary"');
  });

  it('adds article timestamps only for article pages', () => {
    const articleHead = buildHead({
      site,
      page: {
        url: '/blog/post',
        title: 'Post',
        type: 'article',
        publishedTime: '2026-11-20',
        modifiedTime: '2026-12-02T10:00:00Z',
        author: 'Dana Whitfield',
      },
    });
    expect(articleHead.html).toContain('article:published_time" content="2026-11-20"');
    expect(articleHead.html).toContain('article:modified_time" content="2026-12-02T10:00:00.000Z"');
    expect(buildHead({ site, page }).html).not.toContain('article:published_time');
  });

  it('escapes attribute values', () => {
    const head = buildHead({
      site,
      page: { url: '/a', title: 'Beans & "Brews"', description: '5 < 6 & more' },
    });
    expect(head.html).toContain('<title>Beans &amp; &quot;Brews&quot;</title>');
    expect(head.html).toContain('content="5 &lt; 6 &amp; more"');
  });

  it('normalizes locale for Open Graph', () => {
    const head = buildHead({ site: { ...site, locale: 'en-GB' }, page: { url: '/a', title: 'A' } });
    expect(head.html).toContain('og:locale" content="en_GB"');
  });
});
