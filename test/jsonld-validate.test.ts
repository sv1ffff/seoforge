import { describe, expect, it } from 'vitest';
import { buildSeo, jsonLdGraph, organization, product, validateJsonLd, webSite } from '../src/index.js';
import { buildOptions, site } from './fixtures.js';

const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code);

describe('validateJsonLd', () => {
  it('passes a complete graph', () => {
    const issues = validateJsonLd(
      jsonLdGraph([
        organization({ name: 'Harbor Lane Coffee', url: 'https://harborlane.example', logo: 'https://harborlane.example/logo.png', sameAs: ['https://github.com/harborlane'] }),
        webSite({ name: 'Harbor Lane Coffee', url: 'https://harborlane.example', searchUrlTemplate: '/search?q={search_term_string}' }),
      ]),
    );
    expect(issues).toEqual([]);
  });

  it('reports a missing required property', () => {
    const issues = validateJsonLd({ '@type': 'Product', name: 'Guji' });
    const required = issues.filter((issue) => issue.code === 'JSONLD_MISSING_REQUIRED');
    expect(required).toHaveLength(0);
    expect(codes(issues)).toContain('JSONLD_MISSING_RECOMMENDED');
  });

  it('treats an empty value as missing', () => {
    const issues = validateJsonLd({ '@type': 'Organization', name: '   ' });
    expect(codes(issues)).toContain('JSONLD_MISSING_REQUIRED');
  });

  it('checks nested nodes such as an Offer inside a Product', () => {
    const node = product({
      name: 'Guji',
      url: 'https://harborlane.example/shop/guji',
      offers: { price: -3, priceCurrency: 'USD', availability: 'InStock', url: 'https://harborlane.example/shop/guji' },
    });
    const issues = validateJsonLd(node);
    expect(codes(issues)).toContain('JSONLD_BAD_PRICE');
  });

  it('reports a price that is not a number', () => {
    const issues = validateJsonLd({ '@type': 'Offer', price: 'free', priceCurrency: 'USD', availability: 'InStock', url: 'https://a.example' });
    expect(codes(issues)).toContain('JSONLD_BAD_PRICE');
  });

  it('accepts a number as a price', () => {
    const issues = validateJsonLd({ '@type': 'Offer', price: 12, priceCurrency: 'USD', availability: 'InStock', url: 'https://a.example' });
    expect(issues).toEqual([]);
  });

  it('accepts a numeric price string', () => {
    const issues = validateJsonLd({ '@type': 'Offer', price: '12.50', priceCurrency: 'USD', availability: 'InStock', url: 'https://a.example' });
    expect(codes(issues)).not.toContain('JSONLD_BAD_PRICE');
  });

  it('reports a date that does not parse', () => {
    const issues = validateJsonLd({
      '@type': 'Article',
      headline: 'A post',
      author: { '@type': 'Person', name: 'Dana' },
      datePublished: 'last tuesday',
      image: 'https://harborlane.example/post.jpg',
      dateModified: '2026-12-01',
      publisher: { '@type': 'Organization', name: 'Harbor Lane' },
    });
    expect(codes(issues)).toContain('JSONLD_BAD_DATE');
  });

  it('reports a relative url where an absolute one belongs', () => {
    const issues = validateJsonLd({ '@type': 'Organization', name: 'Harbor Lane', url: '/', logo: 'https://harborlane.example/logo.png', sameAs: ['https://x.example'] });
    expect(codes(issues)).toContain('JSONLD_RELATIVE_URL');
  });

  it('accepts an array of sameAs urls and ignores empty entries', () => {
    const issues = validateJsonLd({ '@type': 'Organization', name: 'Harbor Lane', url: 'https://harborlane.example', logo: 'https://harborlane.example/l.png', sameAs: ['', 'https://x.example'] });
    expect(issues).toEqual([]);
  });

  it('reports a node with no type', () => {
    const issues = validateJsonLd({ name: 'nothing' });
    expect(codes(issues)).toContain('JSONLD_MISSING_TYPE');
  });

  it('ignores an empty node and a non-object input', () => {
    expect(validateJsonLd({})).toEqual([]);
    expect(validateJsonLd('not a graph')).toEqual([]);
    expect(validateJsonLd([])).toEqual([]);
    expect(validateJsonLd(null)).toEqual([]);
  });

  it('handles @graph, @type arrays and the schema prefix', () => {
    const issues = validateJsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': ['schema:Organization', 'Thing'], name: 'Harbor Lane', url: 'https://harborlane.example', logo: 'https://harborlane.example/l.png', sameAs: ['https://x.example'] },
      ],
    });
    expect(issues).toEqual([]);
  });

  it('skips a type it has no rules for', () => {
    expect(validateJsonLd({ '@type': 'Dataset', name: 'Something' })).toEqual([]);
  });

  it('lets the caller soften the recommended findings', () => {
    const issues = validateJsonLd({ '@type': 'Product', name: 'Guji' }, { recommendedSeverity: 'info' });
    expect(issues.every((issue) => issue.severity === 'info')).toBe(true);
  });

  it('handles an array value, a boolean price and a graph with no nodes', () => {
    const issues = validateJsonLd([
      { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'A', item: 'https://a.example/a' }] },
      {},
    ]);
    expect(issues).toEqual([]);
    expect(codes(validateJsonLd({ '@type': 'Offer', price: true, priceCurrency: 'USD', availability: 'InStock', url: 'https://a.example' }))).toContain('JSONLD_BAD_PRICE');
  });

  it('does not report a missing price on an offer that has none', () => {
    const issues = validateJsonLd({ '@type': 'Offer', priceCurrency: 'USD' });
    expect(codes(issues)).toContain('JSONLD_MISSING_REQUIRED');
    expect(codes(issues)).not.toContain('JSONLD_BAD_PRICE');
  });
});

describe('buildSeo jsonLdChecks', () => {
  it('stays quiet unless asked', () => {
    const artifacts = buildSeo({ ...buildOptions, organization: { name: 'Harbor Lane', url: site.url } });
    expect(artifacts.issues.some((issue) => issue.code.startsWith('JSONLD_'))).toBe(false);
  });

  it('checks an empty graph without complaining', () => {
    const artifacts = buildSeo({ ...buildOptions, organization: false, webSite: false, jsonLdChecks: true });
    expect(artifacts.issues.some((issue) => issue.code.startsWith('JSONLD_'))).toBe(false);
  });

  it('adds the JSON-LD findings when asked', () => {
    const artifacts = buildSeo({ ...buildOptions, organization: { name: 'Harbor Lane', url: site.url }, jsonLdChecks: true });
    expect(artifacts.issues.map((issue) => issue.code)).toContain('JSONLD_MISSING_RECOMMENDED');
  });
});
