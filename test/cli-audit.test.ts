import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { runCli, type CliIo } from '../src/cli.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-audit-cli-'));
  tempDirs.push(dir);
  return dir;
}

function collector(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('audit command', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? '/';
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      if (url === '/') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(`<!doctype html><html lang="en"><head>
          <title>Harbor Lane Coffee | Roasted weekly</title>
          <meta name="description" content="Coffee roasted weekly and shipped the same day from Portsmouth.">
          <meta name="viewport" content="width=device-width">
          <meta property="og:title" content="Harbor Lane">
          <meta property="og:image" content="${origin}/og.jpg">
          <meta name="twitter:card" content="summary">
          <link rel="canonical" href="${origin}/">
          <script type="application/ld+json">{"@type":"Article","@id":"${origin}/#a"}</script>
        </head><body><h1>Coffee</h1><img src="/a.jpg" alt="Bags"><p>${'word '.repeat(200)}</p>
        <a href="/about">About</a></body></html>`);
        return;
      }
      if (url === '/about') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end('<title>About</title>');
        return;
      }
      if (url === '/robots.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
        return;
      }
      if (url === '/sitemap.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(`<?xml version="1.0"?><urlset><url><loc>${origin}/</loc></url></urlset>`);
        return;
      }
      if (url === '/llms.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end('# Harbor Lane\n\n> Coffee.\n');
        return;
      }
      response.writeHead(404, { 'content-type': 'text/html' });
      response.end('<title>Not found</title>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it('prints a readable report and exits 0', async () => {
    const io = collector();
    const code = await runCli(['audit', base, '--max-pages', '5'], io);
    const text = io.out.join('\n');

    expect(code).toBe(0);
    expect(text).toContain(`SEO audit of ${base}`);
    expect(text).toMatch(/Score \d+\/100 \([A-F]\)/);
    expect(text).toContain('Fixes, highest impact first');
    expect(text).toContain('robots.txt ok');
  });

  it('prints JSON when asked', async () => {
    const io = collector();
    await runCli(['audit', base, '--json', '--max-pages', '2'], io);
    const report = JSON.parse(io.out.join('\n')) as { score: { total: number }; pages: unknown[] };
    expect(report.score.total).toBeGreaterThanOrEqual(0);
    expect(report.pages.length).toBeGreaterThan(0);
  });

  it('writes a markdown file', async () => {
    const dir = await tempDir();
    const io = collector();
    const code = await runCli(['audit', base, '--markdown', 'audit.md', '--max-pages', '2'], io, { cwd: dir });

    expect(code).toBe(0);
    expect(await readFile(join(dir, 'audit.md'), 'utf8')).toContain('# SEO audit:');
    expect(io.out.join('\n')).toContain('wrote');
  });

  it('writes an html report', async () => {
    const dir = await tempDir();
    const io = collector();
    const code = await runCli(['audit', base, '--html', 'report.html', '--max-pages', '2'], io, { cwd: dir });
    expect(code).toBe(0);
    const html = await readFile(join(dir, 'report.html'), 'utf8');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('SEO audit of');
    expect(io.out.join('\n')).toContain('wrote');
  });

  it('writes markdown to an absolute path without a cwd and stays quiet with json', async () => {
    const dir = await tempDir();
    const target = join(dir, 'abs.md');
    const io = collector();
    const code = await runCli(['audit', base, '--markdown', target, '--json', '--max-pages', '1'], io);

    expect(code).toBe(0);
    expect(await readFile(target, 'utf8')).toContain('# SEO audit:');
    expect(io.out.join('\n')).not.toContain('wrote');
  });

  it('fails the run when the score is below the minimum', async () => {
    const io = collector();
    const code = await runCli(['audit', base, '--min-score', '100', '--max-pages', '2'], io);
    expect(code).toBe(1);
    expect(io.err.join('\n')).toContain('below the minimum');
  });

  it('stays quiet when asked', async () => {
    const io = collector();
    await runCli(['audit', base, '--quiet', '--max-pages', '1'], io);
    expect(io.out).toEqual([]);
  });

  it('accepts the concurrency flag', async () => {
    const io = collector();
    expect(await runCli(['audit', base, '--concurrency', '1', '--max-pages', '2'], io)).toBe(0);
  });

  it('needs a URL', async () => {
    const io = collector();
    expect(await runCli(['audit'], io)).toBe(2);
    expect(io.err[0]).toContain('audit needs a URL');
  });

  it('reports a target it cannot reach', async () => {
    const io = collector();
    const code = await runCli(['audit', 'https://nope.example'], io, {
      fetch: async () => {
        throw new Error('ENOTFOUND');
      },
    });
    expect(code).toBe(0);
    expect(io.out.join('\n')).toContain('FETCH_FAILED');
  });

  it('exits 2 when the URL itself is unusable', async () => {
    const io = collector();
    const code = await runCli(['audit', 'http://[::1'], io);
    expect(code).toBe(2);
    expect(io.err.join('\n')).toContain('could not audit');
  });
});

describe('init command', () => {
  it('writes a starter config without a URL', async () => {
    const dir = await tempDir();
    const io = collector();
    expect(await runCli(['init'], io, { cwd: dir })).toBe(0);

    const text = await readFile(join(dir, 'seo.config.mjs'), 'utf8');
    expect(text).toContain('export default {');
    expect(text).toContain('name: "My site"');
    expect(text).toContain('// Add one sentence about the site.');
    expect(text).not.toContain('description:');
    expect(io.out[0]).toContain('wrote');
  });

  it('fills the config from a live page', async () => {
    const dir = await tempDir();
    const io = collector();
    const code = await runCli(['init', '--url', 'https://harborlane.example/shop'], io, {
      cwd: dir,
      fetch: async () =>
        new Response('<title>Harbor Lane Coffee</title><meta name="description" content="Roasted weekly.">', {
          status: 200,
        }),
    });

    expect(code).toBe(0);
    const text = await readFile(join(dir, 'seo.config.mjs'), 'utf8');
    expect(text).toContain('name: "Harbor Lane Coffee"');
    expect(text).toContain('description: "Roasted weekly."');
    expect(text).toContain('url: "https://harborlane.example"');
  });

  it('adds https to a bare host', async () => {
    const dir = await tempDir();
    const io = collector();
    await runCli(['init', '-u', 'harborlane.example'], io, {
      cwd: dir,
      fetch: async () => new Response('<title>Bare</title>', { status: 200 }),
    });
    const text = await readFile(join(dir, 'seo.config.mjs'), 'utf8');
    expect(text).toContain('url: "https://harborlane.example"');
    expect(text).toContain('// Add one sentence about the site.');
  });

  it('refuses to overwrite unless forced', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'seo.config.mjs'), 'export default {};', 'utf8');
    const io = collector();

    expect(await runCli(['init'], io, { cwd: dir })).toBe(2);
    expect(io.err[0]).toContain('already exists');

    expect(await runCli(['init', '--force'], io, { cwd: dir })).toBe(0);
    expect(await readFile(join(dir, 'seo.config.mjs'), 'utf8')).toContain('name: "My site"');
  });

  it('writes a blank config when the page cannot be read', async () => {
    const dir = await tempDir();
    const io = collector();
    const code = await runCli(['init', '--url', 'https://down.example'], io, {
      cwd: dir,
      fetch: async () => {
        throw new Error('ENOTFOUND');
      },
    });

    expect(code).toBe(0);
    expect(io.err.join('\n')).toContain('could not read');
    expect(await readFile(join(dir, 'seo.config.mjs'), 'utf8')).toContain('name: "My site"');
  });

  it('writes to a custom path and creates the directory', async () => {
    const dir = await tempDir();
    const io = collector();
    await runCli(['init', '--out', 'config/seo.mjs'], io, { cwd: dir });
    expect(await readFile(join(dir, 'config', 'seo.mjs'), 'utf8')).toContain('export default {');
  });

  it('resolves the path from the working directory when no cwd is given', async () => {
    const dir = await tempDir();
    const io = collector();
    await runCli(['init', '--out', join(dir, 'nested', 'seo.config.mjs')], io);
    expect(await readFile(join(dir, 'nested', 'seo.config.mjs'), 'utf8')).toContain('export default {');
  });
});

describe('baseline, badge and regression flags', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(
        '<!doctype html><html lang="en"><head><title>Baseline page for the audit</title><meta name="description" content="A page the baseline tests audit."><link rel="canonical" href="https://baseline.example/"></head><body><h1>Baseline</h1><p>Some words so the page is not thin.</p></body></html>',
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it('saves a baseline and compares the next run against it', async () => {
    const dir = await tempDir();
    const io = collector();
    const first = await runCli(['audit', base, '--save-baseline', 'baseline.json', '--max-pages', '2', '--quiet'], io, { cwd: dir });
    expect(first).toBe(0);
    const saved = JSON.parse(await readFile(join(dir, 'baseline.json'), 'utf8'));
    expect(saved.score.total).toBeGreaterThanOrEqual(0);

    const second = await runCli(['audit', base, '--baseline', 'baseline.json', '--max-pages', '2'], io, { cwd: dir });
    expect(second).toBe(0);
    expect(io.out.join('\n')).toContain('Regression: no');
  });

  it('says where the baseline went, unless the output is json or quiet', async () => {
    const dir = await tempDir();
    const io = collector();
    expect(await runCli(['audit', base, '--save-baseline', 'b1.json', '--max-pages', '1'], io, { cwd: dir })).toBe(0);
    expect(io.out.join('\n')).toContain('wrote');

    const quietIo = collector();
    expect(await runCli(['audit', base, '--save-baseline', 'b2.json', '--json', '--max-pages', '1'], quietIo, { cwd: dir })).toBe(0);
    expect(quietIo.out.join('\n')).not.toContain('wrote');
  });

  it('writes an svg badge', async () => {
    const dir = await tempDir();
    const io = collector();
    const code = await runCli(['audit', base, '--badge', 'badge.svg', '--max-pages', '1'], io, { cwd: dir });
    expect(code).toBe(0);
    const svg = await readFile(join(dir, 'badge.svg'), 'utf8');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('/100');
  });

  it('fails on a regression when asked', async () => {
    const dir = await tempDir();
    const io = collector();
    await runCli(['audit', base, '--save-baseline', 'baseline.json', '--max-pages', '2', '--quiet'], io, { cwd: dir });

    const baselinePath = join(dir, 'baseline.json');
    const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
    baseline.score.total = 100;
    baseline.issues = [];
    await writeFile(baselinePath, JSON.stringify(baseline), 'utf8');

    const code = await runCli(['audit', base, '--baseline', 'baseline.json', '--fail-on-regression', '--max-pages', '2'], io, { cwd: dir });
    expect(code).toBe(1);
    expect(io.err.join('\n')).toContain('regressed');
  });

  it('resolves absolute paths without a cwd', async () => {
    const dir = await tempDir();
    const io = collector();
    const baselinePath = join(dir, 'absolute.json');
    expect(await runCli(['audit', base, '--save-baseline', baselinePath, '--max-pages', '1', '--quiet'], io)).toBe(0);
    expect(await runCli(['audit', base, '--baseline', baselinePath, '--max-pages', '1', '--quiet'], io)).toBe(0);
    expect(JSON.parse(await readFile(baselinePath, 'utf8')).score.total).toBeGreaterThanOrEqual(0);
  });

  it('exits 1 on an error-level finding when asked, and 0 otherwise', async () => {
    const io = collector();
    const broken = (async () =>
      new Response('<!doctype html><html><head><title>Down</title></head><body><h1>Down</h1></body></html>', {
        status: 500,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch;

    expect(await runCli(['audit', 'https://a.example/', '--quiet'], io, { fetch: broken })).toBe(0);

    const strict = collector();
    const code = await runCli(['audit', 'https://a.example/', '--fail-on-errors', '--quiet'], strict, { fetch: broken });
    expect(code).toBe(1);
    expect(strict.err.join('\n')).toContain('error(s) found');
  });

  it('exits 0 on the same flag when nothing is at error level', async () => {
    const clean = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url).pathname;
      if (path === '/robots.txt') return new Response('User-agent: *\nAllow: /\nSitemap: https://clean.example/sitemap.xml\n', { status: 200 });
      if (path === '/sitemap.xml') return new Response('<urlset><url><loc>https://clean.example/</loc></url></urlset>', { status: 200 });
      if (path === '/llms.txt') return new Response('# Clean\n\n> A clean site.\n', { status: 200 });
      return new Response(
        `<!doctype html><html lang="en"><head><title>A page title that is long enough</title>` +
          `<meta name="description" content="A description that is long enough to be useful and under the limit." />` +
          `<meta name="viewport" content="width=device-width, initial-scale=1" />` +
          `<meta property="og:title" content="Clean" /><meta property="og:image" content="https://clean.example/og.png" />` +
          `<meta name="twitter:card" content="summary_large_image" />` +
          `<link rel="canonical" href="https://clean.example/" />` +
          `<script type="application/ld+json">{"@type":"Article"}</script></head>` +
          `<body><main><h1>Clean</h1><p>${'Words that say what the page is for and who it is for. '.repeat(20)}</p></main></body></html>`,
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    }) as unknown as typeof fetch;

    const io = collector();
    expect(await runCli(['audit', 'https://clean.example/', '--fail-on-errors', '--quiet'], io, { fetch: clean })).toBe(0);
    expect(io.err.join('\n')).toBe('');
  });

  it('stops when the baseline cannot be read', async () => {
    const dir = await tempDir();
    const io = collector();
    const code = await runCli(['audit', base, '--baseline', 'missing.json'], io, { cwd: dir });
    expect(code).toBe(2);
    expect(io.err.join('\n')).toContain('could not read the baseline');
  });

  it('keeps quiet about the comparison when asked', async () => {
    const dir = await tempDir();
    const io = collector();
    await runCli(['audit', base, '--save-baseline', 'baseline.json', '--max-pages', '1', '--quiet'], io, { cwd: dir });
    const code = await runCli(['audit', base, '--baseline', 'baseline.json', '--max-pages', '1', '--quiet'], io, { cwd: dir });
    expect(code).toBe(0);
    expect(io.out.join('\n')).not.toContain('Regression');
  });
});
