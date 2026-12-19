import { describe, expect, it } from 'vitest';
import { formatLint, lintHtml } from '../src/index.js';
import { seoPlugin } from '../src/adapters/vite.js';
import { buildOptions } from './fixtures.js';

const GOOD = `<!doctype html><html lang="en"><head>
<title>Pricing for small teams</title>
<meta name="description" content="One weekly rate, two week minimum, booked a month ahead.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://harborlane.example/pricing">
<meta property="og:title" content="Pricing"><meta property="og:description" content="Rates.">
<meta property="og:image" content="https://harborlane.example/og.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Pricing"}</script>
</head><body><main><h1>Pricing</h1><h2>Rates</h2><p>${'Words about the pricing page. '.repeat(30)}</p><img src="/a.png" alt="A chart"></main></body></html>`;

describe('lintHtml', () => {
  it('passes a page that follows the rules', () => {
    expect(lintHtml(GOOD, { url: 'https://harborlane.example/pricing' })).toEqual([]);
  });

  it('reports a page with no canonical, description or h1', () => {
    const codes = lintHtml('<html><head><title>Thin</title></head><body></body></html>', { url: 'https://harborlane.example/thin' }).map((issue) => issue.code);
    expect(codes).toContain('CANONICAL_MISSING');
    expect(codes).toContain('DESCRIPTION_MISSING');
    expect(codes).toContain('H1_MISSING');
    expect(codes).toContain('LANG_MISSING');
  });

  it('reports an image without alt text', () => {
    const html = GOOD.replace('<img src="/a.png" alt="A chart">', '<img src="/a.png">');
    expect(lintHtml(html, { url: 'https://harborlane.example/pricing' }).map((issue) => issue.code)).toContain('IMAGE_ALT_MISSING');
  });

  it('reads a robots meta tag', () => {
    const html = GOOD.replace('</head>', '<meta name="robots" content="noindex, follow"></head>');
    expect(lintHtml(html, { url: 'https://harborlane.example/pricing' }).map((issue) => issue.code)).toContain('NOINDEX');
  });

  it('reports a missing twitter card', () => {
    const html = GOOD.replace('<meta name="twitter:card" content="summary_large_image">', '');
    expect(lintHtml(html, { url: 'https://harborlane.example/pricing' }).map((issue) => issue.code)).toContain('TWITTER_CARD_MISSING');
  });

  it('accepts a path instead of a full url', () => {
    const issues = lintHtml('<html><head><title>X</title><link rel="canonical" href="http://localhost/pricing"></head></html>', { url: 'pricing' });
    expect(issues.map((issue) => issue.code)).not.toContain('CANONICAL_RELATIVE');
    expect(lintHtml('<html></html>', { url: '/pricing' }).length).toBeGreaterThan(0);
  });

  it('works with no url and a status', () => {
    const issues = lintHtml('<html><head><title>X</title></head></html>', { status: 404 });
    expect(issues.map((issue) => issue.code)).toContain('HTTP_ERROR');
  });

  it('formats the findings as lines', () => {
    const lines = formatLint(lintHtml('<html></html>'));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toMatch(/^(error|warning|info) [A-Z_]+: /);
  });
});

describe('the vite plugin warns during development', () => {
  const fakeServer = () => {
    const messages: string[] = [];
    return { messages, server: { config: { logger: { warn: (message: string) => messages.push(message) } }, middlewares: { use: () => {} } } };
  };

  const plugin = (options: Record<string, unknown> = {}) => {
    const created = seoPlugin({ ...buildOptions, ...options });
    const { messages, server } = fakeServer();
    (created.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' }, command: 'serve' });
    (created.configureServer as (server: unknown) => void)(server);
    const transform = created.transformIndexHtml as unknown as (html: string) => string;
    return { messages, transform };
  };

  it('prints what the audit would flag', () => {
    const { messages, transform } = plugin();
    transform('<html><head><title>Thin</title></head><body></body></html>');
    expect(messages.join('\n')).toContain('CANONICAL_MISSING');
    expect(messages.every((message) => message.startsWith('seoforge: '))).toBe(true);
  });

  it('says nothing about a page that is fine', () => {
    const { messages, transform } = plugin({ page: { url: '/pricing', title: 'Pricing' } });
    transform(GOOD);
    expect(messages).toEqual([]);
  });

  it('lints the home page when the config has no page', () => {
    const { messages, transform } = plugin({ page: undefined });
    transform(GOOD.replace('https://harborlane.example/pricing', 'https://harborlane.example/'));
    expect(messages).toEqual([]);
  });

  it('stays quiet when linting is off', () => {
    const { messages, transform } = plugin({ lint: false });
    transform('<html></html>');
    expect(messages).toEqual([]);
  });

  it('only warns about the same file once', () => {
    const { messages, transform } = plugin();
    const thin = '<html><head><title>Thin</title></head></html>';
    transform(thin);
    const first = messages.length;
    transform(thin);
    expect(messages.length).toBe(first);
  });

  it('does not lint a production build', () => {
    const created = seoPlugin(buildOptions);
    (created.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' }, command: 'build' });
    const { messages, server } = fakeServer();
    (created.configureServer as (server: unknown) => void)(server);
    (created.transformIndexHtml as unknown as (html: string) => string)('<html></html>');
    expect(messages).toEqual([]);
  });

  it('skips linting when no dev server was configured', () => {
    const created = seoPlugin(buildOptions);
    (created.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' }, command: 'serve' });
    expect((created.transformIndexHtml as unknown as (html: string) => string)('<html></html>')).toContain('<html>');
  });
});
