import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectMigrationSource,
  migrateConfig,
  migrateFromNextSeo,
  migrateFromNextSitemap,
  migrationNotes,
  renderMigratedConfig,
} from '../src/migrate.js';
import { runCli, type CliIo } from '../src/cli.js';

const dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-migrate-'));
  dirs.push(dir);
  return dir;
}

function collector(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

const NEXT_SITEMAP = `module.exports = {
  siteUrl: 'https://shop.example',
  generateRobotsTxt: true,
  sitemapSize: 5000,
  changefreq: 'weekly',
  priority: 0.7,
  exclude: ['/cart', '/checkout'],
  robotsTxtOptions: { policies: [{ userAgent: '*', allow: '/' }] },
  outDir: './public',
};
`;

const NEXT_SEO = `export default {
  title: 'Shop Example',
  description: 'Handmade rugs from Cairo.',
  canonical: 'https://shop.example',
  openGraph: { type: 'website', site_name: 'Shop Example', images: ['https://shop.example/card.png'] },
  twitter: { handle: '@shopexample', cardType: 'summary_large_image' },
  additionalLinkTags: [{ rel: 'icon', href: '/favicon.ico' }],
};
`;

describe('detectMigrationSource', () => {
  it('spots next-sitemap configs by name and content', () => {
    expect(detectMigrationSource('next-sitemap.config.js', '')).toBe('next-sitemap');
    expect(detectMigrationSource('seo.js', NEXT_SITEMAP)).toBe('next-sitemap');
  });

  it('spots next-seo configs by name and content', () => {
    expect(detectMigrationSource('next-seo.config.ts', '')).toBe('next-seo');
    expect(detectMigrationSource('seo.js', NEXT_SEO)).toBe('next-seo');
  });

  it('returns unknown for anything else', () => {
    expect(detectMigrationSource('random.js', 'export default { hello: 1 };')).toBe('unknown');
  });
});

describe('migrateFromNextSitemap', () => {
  const result = migrateFromNextSitemap(NEXT_SITEMAP);

  it('carries the site URL and turns exclusions into robots rules', () => {
    expect(result.source).toBe('next-sitemap');
    expect(result.config.site.url).toBe('https://shop.example');
    expect(result.config.robots?.rules?.[0]).toEqual({ userAgent: '*', allow: ['/'], disallow: ['/cart', '/checkout'] });
  });

  it('carries the sitemap defaults', () => {
    expect(result.config.sitemap).toEqual({ defaultChangefreq: 'weekly', defaultPriority: 0.7 });
  });

  it('reports what it could not map', () => {
    expect(result.mapped).toContain('siteUrl -> site.url');
    expect(result.unmapped.join('\n')).toContain('sitemapSize');
    expect(result.unmapped.join('\n')).toContain('robotsTxtOptions');
    expect(result.unmapped.join('\n')).toContain('outDir');
  });

  it('works with a bare siteUrl and nothing else', () => {
    const bare = migrateFromNextSitemap("module.exports = { siteUrl: 'https://bare.example' };");
    expect(bare.config.site.url).toBe('https://bare.example');
    expect(bare.config.robots).toBeUndefined();
    expect(bare.config.sitemap).toBeUndefined();
    expect(bare.unmapped).toEqual([]);
  });

  it('ignores an empty exclude list', () => {
    const empty = migrateFromNextSitemap("module.exports = { siteUrl: 'https://a.example', exclude: [] };");
    expect(empty.config.robots).toBeUndefined();
  });

  it('reports additionalPaths as a decision', () => {
    const withPaths = migrateFromNextSitemap("module.exports = { siteUrl: 'https://a.example', additionalPaths: ['/x'] };");
    expect(withPaths.unmapped.join('\n')).toContain('additionalPaths');
  });

  it('keeps a changefreq without a priority', () => {
    const half = migrateFromNextSitemap("module.exports = { changefreq: 'daily' };");
    expect(half.config.sitemap).toEqual({ defaultChangefreq: 'daily' });
  });

  it('keeps a priority without a changefreq', () => {
    const half = migrateFromNextSitemap('module.exports = { priority: 0.4 };');
    expect(half.config.sitemap).toEqual({ defaultPriority: 0.4 });
  });
});

describe('migrateFromNextSeo', () => {
  const result = migrateFromNextSeo(NEXT_SEO);

  it('carries the site identity', () => {
    expect(result.source).toBe('next-seo');
    expect(result.config.site).toEqual({
      name: 'Shop Example',
      url: 'https://shop.example',
      description: 'Handmade rugs from Cairo.',
      image: 'https://shop.example/card.png',
      twitter: '@shopexample',
    });
  });

  it('reports the fields it cannot carry', () => {
    expect(result.mapped).toContain('openGraph.images -> site.image');
    expect(result.unmapped.join('\n')).toContain('additionalLinkTags');
    expect(result.unmapped.join('\n')).toContain('card type');
  });

  it('falls back to the title when there is no site name', () => {
    const only = migrateFromNextSeo("export default { title: 'Just A Title', url: 'https://x.example' };");
    expect(only.config.site.name).toBe('Just A Title');
    expect(only.config.site.description).toBeUndefined();
  });

  it('flags the noindex escape hatch', () => {
    const all = migrateFromNextSeo('export default { dangerouslySetAllPagesToNoIndex: true };');
    expect(all.unmapped.join('\n')).toContain('dangerouslySetAllPagesToNoIndex');
    expect(all.config.site.url).toBe('https://example.com');
  });
});

describe('migrateConfig', () => {
  it('routes to the right converter', () => {
    expect(migrateConfig('next-sitemap.config.js', NEXT_SITEMAP).source).toBe('next-sitemap');
    expect(migrateConfig('next-seo.config.js', NEXT_SEO).source).toBe('next-seo');
  });

  it('returns an empty result for unknown files', () => {
    const result = migrateConfig('other.js', 'export default {};');
    expect(result).toEqual({
      source: 'unknown',
      config: { site: { name: 'My site', url: 'https://example.com' }, routes: [] },
      mapped: [],
      unmapped: [],
    });
  });
});

describe('renderMigratedConfig', () => {
  it('writes a config a user can edit', () => {
    const text = renderMigratedConfig(migrateFromNextSitemap(NEXT_SITEMAP));
    expect(text).toContain("url: \"https://shop.example\"");
    expect(text).toContain('routes: []');
    expect(text).toContain('"disallow"');
    expect(text.trimEnd().endsWith('};')).toBe(true);
  });

  it('leaves out sections the source never set', () => {
    const text = renderMigratedConfig(migrateFromNextSeo("export default { title: 'T' };"));
    expect(text).not.toContain('robots:');
    expect(text).not.toContain('sitemap:');
    expect(text).toContain('name: "T"');
  });
});

describe('migrationNotes', () => {
  it('lists what mapped, what did not, and the routes still to add', () => {
    const notes = migrationNotes(migrateFromNextSitemap(NEXT_SITEMAP));
    expect(notes[0]).toMatch(/^mapped: /);
    expect(notes.some((note) => note.startsWith('not mapped: '))).toBe(true);
    expect(notes.at(-1)).toContain('routes: add the pages you want indexed');
  });

  it('says nothing about routes when there are some', () => {
    const result = migrateFromNextSitemap(NEXT_SITEMAP);
    result.config.routes = [{ url: '/', title: 'Home' }];
    expect(migrationNotes(result).some((note) => note.startsWith('routes:'))).toBe(false);
  });
});

describe('seoforge migrate', () => {
  it('finds a config in the working directory and writes seo.config.mjs', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'next-sitemap.config.js'), NEXT_SITEMAP);
    const io = collector();

    expect(await runCli(['migrate'], io, { cwd: dir })).toBe(0);
    expect(io.out).toContain(`wrote ${join(dir, 'seo.config.mjs')}`);
    const written = await readFile(join(dir, 'seo.config.mjs'), 'utf8');
    expect(written).toContain('https://shop.example');
  });

  it('reads a file given on the command line', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'seo.js'), NEXT_SEO);
    const io = collector();

    expect(await runCli(['migrate', 'seo.js', '--out', 'out.mjs'], io, { cwd: dir })).toBe(0);
    expect(await readFile(join(dir, 'out.mjs'), 'utf8')).toContain('Handmade rugs from Cairo.');
  });

  it('refuses to overwrite without --force', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'next-seo.config.js'), NEXT_SEO);
    await writeFile(join(dir, 'seo.config.mjs'), '// mine');
    const io = collector();

    expect(await runCli(['migrate'], io, { cwd: dir })).toBe(2);
    expect(io.err.join('\n')).toContain('already exists');
    expect(await readFile(join(dir, 'seo.config.mjs'), 'utf8')).toBe('// mine');

    const forced = collector();
    expect(await runCli(['migrate', '--force'], forced, { cwd: dir })).toBe(0);
    expect(await readFile(join(dir, 'seo.config.mjs'), 'utf8')).toContain('Shop Example');
  });

  it('prints instead of writing with --print', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'next-seo.config.js'), NEXT_SEO);
    const io = collector();

    expect(await runCli(['migrate', '--print'], io, { cwd: dir })).toBe(0);
    expect(io.out.join('\n')).toContain('export default {');
    await expect(readFile(join(dir, 'seo.config.mjs'), 'utf8')).rejects.toThrow();
  });

  it('uses the current directory when no cwd is passed', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'next-seo.config.js'), NEXT_SEO);
    const io = collector();
    const before = process.cwd();
    process.chdir(dir);
    try {
      expect(await runCli(['migrate'], io)).toBe(0);
    } finally {
      process.chdir(before);
    }
    expect(await readFile(join(dir, 'seo.config.mjs'), 'utf8')).toContain('Shop Example');
  });

  it('explains when there is nothing to migrate', async () => {
    const dir = await tempDir();
    const io = collector();

    expect(await runCli(['migrate'], io, { cwd: dir })).toBe(2);
    expect(io.err.join('\n')).toContain('no config to migrate');
  });

  it('reports a file it cannot read', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'adir'));
    const io = collector();

    expect(await runCli(['migrate', 'adir'], io, { cwd: dir })).toBe(2);
    expect(io.err.join('\n')).toContain('could not read');
  });

  it('rejects a file that is not a supported config', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'other.js'), 'export default { anything: true };');
    const io = collector();

    expect(await runCli(['migrate', 'other.js'], io, { cwd: dir })).toBe(2);
    expect(io.err.join('\n')).toContain('does not look like');
  });

  it('is listed in help', async () => {
    const io = collector();
    expect(await runCli(['help'], io)).toBe(0);
    expect(io.out.join('\n')).toContain('migrate [file]');
  });
});
