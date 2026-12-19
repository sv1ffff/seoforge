import { describe, expect, it } from 'vitest';
import { auditSite, definePlugin, lintHtml, runPlugins, type PluginRule } from '../src/index.js';
import type { PageAudit } from '../src/audit/types.js';

const page: PageAudit = {
  url: 'https://shop.example/pricing',
  finalUrl: 'https://shop.example/pricing',
  status: 200,
  depth: 0,
  contentType: 'text/html',
  redirects: 0,
  wordCount: 400,
  title: 'Pricing',
  alternates: {},
  h1: ['Pricing'],
  headings: [{ level: 1, text: 'Pricing' }],
  hasMain: true,
  emptyLinks: 0,
  unlabelledInputs: 0,
  keywords: ['pricing', 'weekly'],
  linkedUrls: [],
  images: { total: 0, missingAlt: 0 },
  links: { internal: 1, external: 0 },
  jsonLdTypes: [],
  jsonLdBlocks: [],
  noindex: false,
  issues: [],
};

const priceRule: PluginRule = {
  code: 'SHOP_PRICE_HIDDEN',
  category: 'content',
  severity: 'error',
  fix: 'Show the price in the first screen.',
  check: ({ page: checked }) => (checked.keywords.includes('pricing') ? undefined : { message: 'No price on the page.' }),
};

const plugin = definePlugin({ name: 'shop', rules: [priceRule] });

describe('definePlugin', () => {
  it('accepts a plugin with rules', () => {
    expect(plugin.name).toBe('shop');
    expect(plugin.rules).toHaveLength(1);
  });

  it('refuses a plugin without a name or a fix', () => {
    expect(() => definePlugin({ name: ' ', rules: [] })).toThrow('needs a name');
    expect(() => definePlugin({ name: 'x', rules: [{ ...priceRule, code: ' ' }] })).toThrow('no code');
    expect(() => definePlugin({ name: 'x', rules: [{ ...priceRule, fix: ' ' }] })).toThrow('no fix');
  });
});

describe('runPlugins', () => {
  it('returns nothing without plugins', () => {
    expect(runPlugins(undefined, { page })).toEqual([]);
    expect(runPlugins([], { page })).toEqual([]);
  });

  it('reports what a rule returns', () => {
    const issues = runPlugins([plugin], { page: { ...page, keywords: ['delivery'] } });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'SHOP_PRICE_HIDDEN', severity: 'error', category: 'content', count: 1 });
  });

  it('takes a fix and pages from the rule when it gives them', () => {
    const custom = definePlugin({
      name: 'custom',
      rules: [
        {
          code: 'CUSTOM_ONE',
          category: 'social',
          severity: 'info',
          fix: 'Default fix.',
          check: () => ({ message: 'Something.', fix: 'A better fix.', pages: ['https://a.example', 'https://b.example'] }),
        },
      ],
    });
    const issues = runPlugins([custom], { page });
    expect(issues[0]?.fix).toBe('A better fix.');
    expect(issues[0]?.count).toBe(2);
  });

  it('runs inside lintHtml with the html in hand', () => {
    const needsHtml = definePlugin({
      name: 'html',
      rules: [
        {
          code: 'CUSTOM_NO_PHONE',
          category: 'content',
          severity: 'warning',
          fix: 'Add a phone number.',
          check: ({ html }) => (html?.includes('tel:') ? undefined : { message: 'No phone number on the page.' }),
        },
      ],
    });
    const issues = lintHtml('<html><head><title>Contact us today</title></head><body><main><h1>Contact</h1></main></body></html>', { plugins: [needsHtml] });
    expect(issues.map((issue) => issue.code)).toContain('CUSTOM_NO_PHONE');
    const clean = lintHtml('<html><body><a href="tel:+16035550142">Call</a></body></html>', { plugins: [needsHtml] });
    expect(clean.map((issue) => issue.code)).not.toContain('CUSTOM_NO_PHONE');
  });

  it('runs inside a crawl and counts toward the score', async () => {
    const stub = (async () =>
      new Response('<html lang="en"><head><title>Our rates for the shop</title></head><body><main><h1>Rates</h1><p>Call us to hear the number.</p></main></body></html>', {
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch;

    const without = await auditSite('https://shop.example/', { fetch: stub, maxPages: 1, siteFiles: false });
    const withPlugin = await auditSite('https://shop.example/', { fetch: stub, maxPages: 1, siteFiles: false, plugins: [plugin] });
    expect(withPlugin.issues.map((issue) => issue.code)).toContain('SHOP_PRICE_HIDDEN');
    expect(withPlugin.score.total).toBeLessThan(without.score.total);
    expect(withPlugin.pages[0]?.issues.map((issue) => issue.code)).toContain('SHOP_PRICE_HIDDEN');
  });
});
