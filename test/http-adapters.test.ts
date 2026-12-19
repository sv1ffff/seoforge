import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { artifactsFor, buildResponse, createSeoHandlers } from '../src/http.js';
import { seoIntegration } from '../src/adapters/astro.js';
import { seoModule, type NuxtLike, type NitroLike } from '../src/adapters/nuxt.js';
import type { BuildSeoOptions } from '../src/types.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-fw-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const config: BuildSeoOptions = {
  site: { name: 'Framework Test', url: 'https://fw.example', description: 'Testing the adapters.' },
  routes: [
    { url: '/', title: 'Home', description: 'Home page.', lastmod: '2026-12-01' },
    { url: '/about', title: 'About', description: 'About page.', lastmod: '2026-12-02' },
  ],
};

describe('buildResponse', () => {
  it('sets the content type and a cache header', async () => {
    const response = buildResponse('<xml/>', 'application/xml');
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(response.headers.get('cache-control')).toContain('max-age=3600');
    expect(await response.text()).toBe('<xml/>');
  });
});

describe('createSeoHandlers', () => {
  const seo = createSeoHandlers(config);

  it('serves the sitemap', async () => {
    const response = await seo.sitemap();
    expect(response.headers.get('content-type')).toContain('application/xml');
    expect(await response.text()).toContain('<loc>https://fw.example/about</loc>');
  });

  it('serves robots.txt and both llms files', async () => {
    expect(await (await seo.robots()).text()).toContain('User-agent: *');
    expect(await (await seo.llmsTxt()).text()).toContain('# Framework Test');
    expect(await (await seo.llmsFullTxt()).text()).toContain('### [About]');
  });

  it('returns the JSON-LD script tag', () => {
    expect(seo.jsonLdScript()).toContain('<script type="application/ld+json">');
    const bare = createSeoHandlers({ site: { name: 'A', url: 'https://a.example' }, organization: false, webSite: false });
    expect(bare.jsonLdScript()).toBe('');
  });

  it('builds the artifacts once per config object', () => {
    expect(artifactsFor(config)).toBe(artifactsFor(config));
    expect(artifactsFor({ ...config })).not.toBe(artifactsFor(config));
  });
});

describe('astro integration', () => {
  it('writes the files into the build directory', async () => {
    const dir = await tempDir();
    const integration = seoIntegration(config);
    expect(integration.name).toBe('seoforge');

    await integration.hooks['astro:build:done']({ dir: pathToFileURL(`${dir}/`) });
    expect(await readFile(join(dir, 'sitemap.xml'), 'utf8')).toContain('<urlset');
    expect(await readFile(join(dir, 'llms.txt'), 'utf8')).toContain('# Framework Test');
  });

  it('writes only the files it was given', async () => {
    const dir = await tempDir();
    await seoIntegration({ ...config, files: ['robots.txt'] }).hooks['astro:build:done']({
      dir: pathToFileURL(`${dir}/`),
    });
    expect(await readFile(join(dir, 'robots.txt'), 'utf8')).toContain('User-agent:');
    await expect(readFile(join(dir, 'sitemap.xml'), 'utf8')).rejects.toThrow();
  });
});

describe('nuxt module', () => {
  it('hooks nitro and writes the files into the public dir', async () => {
    const dir = await tempDir();
    const hooks: Array<{ name: string; handler: (nitro: NitroLike) => Promise<void> }> = [];
    const nuxt: NuxtLike = {
      hook(name, handler) {
        hooks.push({ name, handler });
      },
    };

    const module = seoModule(config);
    module({}, nuxt);

    expect(hooks[0]?.name).toBe('nitro:build:public-assets');
    await hooks[0]?.handler({ options: { output: { publicDir: dir } } });

    expect(await readFile(join(dir, 'robots.txt'), 'utf8')).toContain('User-agent:');
    expect(await readFile(join(dir, 'llms-full.txt'), 'utf8')).toContain('# Framework Test');
  });

  it('honours the files filter', async () => {
    const dir = await tempDir();
    const hooks: Array<{ handler: (nitro: NitroLike) => Promise<void> }> = [];
    const nuxt: NuxtLike = { hook: (_name, handler) => hooks.push({ handler }) };

    seoModule({ ...config, files: ['llms.txt'] })({}, nuxt);
    await hooks[0]?.handler({ options: { output: { publicDir: dir } } });

    expect(await readFile(join(dir, 'llms.txt'), 'utf8')).toContain('# Framework Test');
    await expect(readFile(join(dir, 'robots.txt'), 'utf8')).rejects.toThrow();
  });
});
