import { describe, expect, it } from 'vitest';
import { buildHead, injectHead } from '../src/index.js';
import { buildOptions, site } from './fixtures.js';

const page = { url: '/shop', title: 'Shop coffee', description: 'Bags and subscriptions.' };
const head = buildHead({ site, page });

describe('injectHead', () => {
  it('adds the tags before the closing head tag', () => {
    const html = '<!doctype html><html><head></head><body></body></html>';
    const out = injectHead(html, head);
    expect(out).toContain('rel="canonical"');
    expect(out.indexOf('<link rel="canonical"')).toBeLessThan(out.indexOf('</head>'));
    expect(out).toContain('<title>Shop coffee</title>');
  });

  it('replaces the existing title instead of adding a second one', () => {
    const html = '<html><head><title>Old title</title></head><body></body></html>';
    const out = injectHead(html, head);
    expect(out).not.toContain('Old title');
    expect(out.match(/<title/g)).toHaveLength(1);
  });

  it('replaces an existing canonical', () => {
    const html = '<html><head><link rel="canonical" href="https://old.example/"></head></html>';
    const out = injectHead(html, head);
    expect(out.match(/rel="canonical"/g)).toHaveLength(1);
    expect(out).toContain('https://harborlane.example/shop');
  });

  it('adds the JSON-LD script when one is passed', () => {
    const out = injectHead('<html><head></head></html>', head, '{"@type":"WebSite"}');
    expect(out).toContain('<script type="application/ld+json">{"@type":"WebSite"}</script>');
  });

  it('takes raw html instead of a head result', () => {
    const out = injectHead('<html><head></head></html>', '<meta name="robots" content="noindex" />');
    expect(out).toContain('<meta name="robots" content="noindex" />');
  });

  it('leaves a document with no head alone', () => {
    expect(injectHead('<p>fragment</p>', head)).toBe('<p>fragment</p>');
  });

  it('works with the head buildSeo produces', () => {
    const out = injectHead('<html><head></head></html>', buildHead({ site, page: buildOptions.page! }));
    expect(out).toContain('og:title');
    expect(out).toContain('hreflang="ar"');
  });
});
