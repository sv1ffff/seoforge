import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateSeo, writeSeoFiles } from '../src/adapters/node.js';
import {
  llmsFullTxtHandler,
  llmsTxtHandler,
  nextJsonLdScript,
  nextMetadata,
  nextRouteHandlers,
  nextSitemapEntries,
  robotsHandler,
  sitemapHandler,
} from '../src/adapters/next.js';
import { seoPlugin } from '../src/adapters/vite.js';
import { buildSeo } from '../src/build.js';
import { buildOptions } from './fixtures.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('node adapter', () => {
  it('writes every artifact and returns the paths', async () => {
    const dir = await tempDir();
    const artifacts = buildSeo(buildOptions);
    const written = await writeSeoFiles(artifacts, dir);

    expect(written).toHaveLength(4);
    expect(await readFile(join(dir, 'robots.txt'), 'utf8')).toBe(artifacts.robots);
    expect(await readFile(join(dir, 'sitemap.xml'), 'utf8')).toBe(artifacts.sitemap);
  });

  it('creates nested directories and can write a subset', async () => {
    const dir = await tempDir();
    const artifacts = buildSeo(buildOptions);
    const written = await writeSeoFiles(artifacts, join(dir, 'public', 'seo'), { files: ['robots.txt'] });

    expect(written).toEqual([join(dir, 'public', 'seo', 'robots.txt')]);
  });

  it('builds and writes in one call', async () => {
    const dir = await tempDir();
    const { artifacts, written } = await generateSeo({ ...buildOptions, outDir: dir });
    expect(written).toHaveLength(4);
    expect(artifacts.files['llms.txt']).toBeDefined();
  });
});

describe('next adapter', () => {
  it('builds metadata Next understands', () => {
    const metadata = nextMetadata(buildOptions);
    expect(metadata.metadataBase.toString()).toBe('https://harborlane.example/');
    expect(metadata.title).toBe('Shop coffee | Harbor Lane Coffee');
    expect(metadata.alternates?.canonical).toBe('https://harborlane.example/shop');
    expect(metadata.alternates?.languages?.ar).toBe('https://harborlane.example/ar/shop');
    expect(metadata.openGraph?.images?.[0]?.width).toBe(1200);
    expect(metadata.robots?.googleBot['max-image-preview']).toBe('large');
    expect(metadata.robots?.index).toBe(true);
  });

  it('serves the sitemap from a route handler', async () => {
    const response = await sitemapHandler(buildOptions)();
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(await response.text()).toContain('<urlset');
  });

  it('serves robots.txt and both llms files', async () => {
    expect(await (await robotsHandler(buildOptions)()).text()).toContain('User-agent: *');
    expect(await (await llmsTxtHandler(buildOptions)()).text()).toContain('# Harbor Lane Coffee');
    expect(await (await llmsFullTxtHandler(buildOptions)()).text()).toContain('### [Shop coffee]');
  });

  it('exposes all handlers together', async () => {
    const handlers = nextRouteHandlers(buildOptions);
    expect(Object.keys(handlers).sort()).toEqual(['llmsFullTxt', 'llmsTxt', 'robots', 'sitemap']);
    expect(await (await handlers.sitemap()).text()).toContain('sitemap');
  });

  it('builds entries for app/sitemap.ts', () => {
    const entries = nextSitemapEntries(buildOptions);
    expect(entries).toHaveLength(6);
    const shop = entries.find((entry) => entry.url.endsWith('/shop'));
    expect(shop?.changeFrequency).toBe('daily');
    expect(shop?.lastModified?.toISOString()).toBe('2026-12-17T09:30:00.000Z');
    expect(shop?.alternates?.languages.ar).toBe('https://harborlane.example/ar/shop');
  });

  it('wraps the JSON-LD in a script tag', () => {
    expect(nextJsonLdScript(buildOptions)).toContain('<script type="application/ld+json">');
  });

  it('reuses the built artifacts between requests', async () => {
    const options = { ...buildOptions };
    const first = await (await sitemapHandler(options)()).text();
    const second = await (await sitemapHandler(options)()).text();
    expect(second).toBe(first);
  });
});

describe('vite adapter', () => {
  it('writes the files on closeBundle', async () => {
    const dir = await tempDir();
    const plugin = seoPlugin({ ...buildOptions, outDir: 'dist' });
    (plugin.configResolved as (config: unknown) => void)({ root: dir, build: { outDir: 'dist' } });
    await (plugin.closeBundle as () => Promise<void>)();

    expect(await readFile(join(dir, 'dist', 'sitemap.xml'), 'utf8')).toContain('<urlset');
    expect(await readFile(join(dir, 'dist', 'llms.txt'), 'utf8')).toContain('# Harbor Lane Coffee');
  });

  it('serves the files from the dev server', async () => {
    const middleware: Array<(req: unknown, res: unknown, next: () => void) => void> = [];
    const plugin = seoPlugin({ ...buildOptions, serve: true });
    (plugin.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' } });
    (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: never) => middleware.push(fn) } });

    expect(middleware).toHaveLength(1);

    const headers: Record<string, string> = {};
    let body = '';
    let fellThrough = false;
    middleware[0]?.(
      { url: '/robots.txt?cache=1' },
      { setHeader: (key: string, value: string) => (headers[key] = value), end: (value: string) => (body = value) },
      () => (fellThrough = true),
    );

    expect(fellThrough).toBe(false);
    expect(headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(body).toContain('User-agent: *');
  });

  it('passes unknown paths down the chain', () => {
    const middleware: Array<(req: unknown, res: unknown, next: () => void) => void> = [];
    const plugin = seoPlugin(buildOptions);
    (plugin.configResolved as (config: unknown) => void)({ root: '/tmp', build: { outDir: 'dist' } });
    (plugin.configureServer as (server: unknown) => void)({ middlewares: { use: (fn: never) => middleware.push(fn) } });

    let fellThrough = false;
    middleware[0]?.({ url: '/index.html' }, { setHeader() {}, end() {} }, () => (fellThrough = true));
    expect(fellThrough).toBe(true);
  });
});

describe('next adapter types', () => {
  // Mirrors the fields Next's Metadata type checks, so a regression here shows
  // up before a consumer hits it.
  type MetadataLike = {
    metadataBase?: URL | null;
    title?: string;
    description?: string;
    alternates?: { canonical?: string | URL | null; languages?: Record<string, string> | null } | null;
    openGraph?: { type?: 'website' | 'article' | 'profile' | 'book' } | null;
    twitter?: { card?: 'summary' | 'summary_large_image' } | null;
    robots?:
      | {
          index?: boolean;
          follow?: boolean;
          googleBot?: { 'max-image-preview'?: 'none' | 'standard' | 'large' };
        }
      | null;
  };

  it('is assignable to a Next-shaped Metadata object', () => {
    const metadata: MetadataLike = nextMetadata(buildOptions);
    expect(metadata.openGraph?.type).toBe('website');
    expect(metadata.robots?.googleBot?.['max-image-preview']).toBe('large');
  });

  it('presents product pages as websites, since Open Graph has no product type', () => {
    const metadata = nextMetadata({
      ...buildOptions,
      page: { url: '/p/1', title: 'A product', type: 'product' },
    });
    expect(metadata.openGraph?.type).toBe('website');
  });

  it('keeps article pages as articles', () => {
    const metadata = nextMetadata({
      ...buildOptions,
      page: { url: '/blog/1', title: 'A post', type: 'article' },
    });
    expect(metadata.openGraph?.type).toBe('article');
  });
});

describe('seoPlugin head tags', () => {
  const page = { url: '/', title: 'Harbor Lane Coffee', description: 'Single origin coffee.' };
  const html = '<!doctype html><html lang="en"><head><title>Old</title></head><body></body></html>';

  const transform = (options: Parameters<typeof seoPlugin>[0], source = html) =>
    (seoPlugin(options).transformIndexHtml as unknown as (html: string) => string)(source);

  it('adds canonical, social tags and JSON-LD to index.html', () => {
    const out = transform({ ...buildOptions, page });
    expect(out).toContain('rel="canonical"');
    expect(out).toContain('property="og:title"');
    expect(out).toContain('name="twitter:card"');
    expect(out).toContain('<script type="application/ld+json">');
    expect(out).toContain('Organization');
    expect(out.indexOf('canonical')).toBeLessThan(out.indexOf('</head>'));
  });

  it('leaves the file alone when injection is off', () => {
    expect(transform({ ...buildOptions, page, injectHead: false })).toBe(html);
  });

  it('leaves the file alone when no page was given', () => {
    const { page: _unused, ...withoutPage } = buildOptions;
    expect(transform(withoutPage)).toBe(html);
  });

  it('replaces a title and canonical already in the file instead of adding more', () => {
    const withCanonical = html.replace('</head>', '<link rel="canonical" href="https://old.example/"></head>');
    const out = transform({ ...buildOptions, page }, withCanonical);
    expect(out.match(/<title/g)).toHaveLength(1);
    expect(out.match(/rel="canonical"/g)).toHaveLength(1);
    expect(out).toContain('https://harborlane.example/');
  });

  it('does not touch a file with no head', () => {
    expect(transform({ ...buildOptions, page }, '<p>bare</p>')).toBe('<p>bare</p>');
  });

  it('skips the JSON-LD script when there is no graph', () => {
    const out = transform({ ...buildOptions, page, organization: false, webSite: false });
    expect(out).toContain('rel="canonical"');
    expect(out).not.toContain('application/ld+json');
  });
});
