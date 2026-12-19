import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { configLoadHint, loadConfigFile, runCli, type CliIo } from '../src/cli.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seoforge-cli-'));
  tempDirs.push(dir);
  return dir;
}

function collector(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
}

const CONFIG = `export default {
  site: { name: 'CLI Test', url: 'https://cli.example', description: 'Testing the CLI.' },
  routes: [
    { url: '/', title: 'Home', description: 'Home page.', lastmod: '2026-12-01' },
    { url: '/about', title: 'About', description: 'About page.', lastmod: '2026-12-02' },
  ],
};
`;

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  vi.restoreAllMocks();
});

describe('runCli basics', () => {
  it('prints usage and exits 2 with no arguments', async () => {
    const io = collector();
    expect(await runCli([], io)).toBe(2);
    expect(io.out[0]).toContain('seoforge <command>');
  });

  it('exits 0 for help', async () => {
    const io = collector();
    expect(await runCli(['help'], io)).toBe(0);
    expect(io.out[0]).toContain('Commands:');
    expect(await runCli(['--help'], collector())).toBe(0);
    expect(await runCli(['-h'], collector())).toBe(0);
  });

  it('prints the package version', async () => {
    const io = collector();
    expect(await runCli(['--version'], io)).toBe(0);
    expect(io.out[0]).toMatch(/^\d+\.\d+\.\d+/);
    expect(await runCli(['-v'], collector())).toBe(0);
  });

  it('rejects an unknown command', async () => {
    const io = collector();
    expect(await runCli(['publish'], io)).toBe(2);
    expect(io.err[0]).toContain('unknown command "publish"');
  });
});

describe('build', () => {
  it('writes every artifact from a config file', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'seo.config.mjs');
    await writeFile(configPath, CONFIG, 'utf8');
    const outDir = join(dir, 'public');

    const io = collector();
    const code = await runCli(['build', '--config', configPath, '--out', outDir], io);

    expect(code).toBe(0);
    expect(io.out.filter((line) => line.startsWith('wrote '))).toHaveLength(4);
    expect(await readFile(join(outDir, 'sitemap.xml'), 'utf8')).toContain('<loc>https://cli.example/about</loc>');
    expect(await readFile(join(outDir, 'robots.txt'), 'utf8')).toContain('Sitemap: https://cli.example/sitemap.xml');
    expect(io.out.some((line) => line.startsWith('WARNING MISSING_LASTMOD'))).toBe(false);
  });

  it('accepts the short flags and stays quiet when asked', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'seo.config.mjs');
    await writeFile(configPath, CONFIG, 'utf8');

    const io = collector();
    const code = await runCli(['build', '-c', configPath, '-o', join(dir, 'out'), '-q'], io);
    expect(code).toBe(0);
    expect(io.out.filter((line) => line.startsWith('wrote '))).toEqual([]);
  });

  it('prints JSON when asked', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'seo.config.mjs');
    await writeFile(configPath, CONFIG, 'utf8');

    const io = collector();
    const code = await runCli(['build', '--config', configPath, '--out', join(dir, 'out'), '--json'], io);
    const payload = JSON.parse(io.out.join('\n')) as { written: string[]; issues: unknown[] };

    expect(code).toBe(0);
    expect(payload.written).toHaveLength(4);
    expect(Array.isArray(payload.issues)).toBe(true);
  });

  it('defaults to seo.config.ts in the working directory', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'seo.config.mjs'), CONFIG, 'utf8');

    const io = collector();
    const code = await runCli(['build', '--out', 'dist-seo'], io, { cwd: dir });
    expect(code).toBe(2);
    expect(io.err[0]).toContain('seo.config.ts');
  });

  it('reads outDir from the config when --out is missing', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'seo.config.mjs');
    await writeFile(
      configPath,
      `export default { seo: { site: { name: 'Nested', url: 'https://nested.example' }, routes: [] }, outDir: 'static' };`,
      'utf8',
    );

    const io = collector();
    expect(await runCli(['build', '--config', configPath], io, { cwd: dir })).toBe(0);
    expect(await readFile(join(dir, 'static', 'llms.txt'), 'utf8')).toContain('# Nested');
  });

  it('accepts a named export and a function config', async () => {
    const dir = await tempDir();
    const named = join(dir, 'named.mjs');
    await writeFile(named, `export const seoConfig = { site: { name: 'Named', url: 'https://named.example' } };`, 'utf8');
    const fn = join(dir, 'fn.mjs');
    await writeFile(fn, `export default () => ({ site: { name: 'Fn', url: 'https://fn.example' } });`, 'utf8');

    expect(await runCli(['build', '-c', named, '-o', join(dir, 'a')], collector())).toBe(0);
    expect(await readFile(join(dir, 'a', 'llms.txt'), 'utf8')).toContain('# Named');
    expect(await runCli(['build', '-c', fn, '-o', join(dir, 'b')], collector())).toBe(0);
    expect(await readFile(join(dir, 'b', 'llms.txt'), 'utf8')).toContain('# Fn');
  });

  it('exits 1 and prints errors on stderr when the config is broken', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'bad.mjs');
    await writeFile(configPath, `export default { site: { name: 'Bad', url: 'not-a-url' }, routes: [] };`, 'utf8');

    const io = collector();
    const code = await runCli(['build', '-c', configPath, '-o', join(dir, 'out')], io);

    expect(code).toBe(1);
    expect(io.err.join('\n')).toContain('SITE_URL_NOT_ABSOLUTE');
  });

  it('exits 2 when the config file is missing', async () => {
    const io = collector();
    expect(await runCli(['build', '-c', join(await tempDir(), 'nope.mjs')], io)).toBe(2);
    expect(io.err[0]).toContain('seoforge:');
  });

  it('exits 2 when the config has no site', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'empty.mjs');
    await writeFile(configPath, 'export default { routes: [] };', 'utf8');

    const io = collector();
    expect(await runCli(['build', '-c', configPath], io)).toBe(2);
    expect(io.err[0]).toContain('without a "site" field');
  });

  it('exits 2 when the config exports nothing usable', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'nothing.mjs');
    await writeFile(configPath, 'export const unrelated = 1;', 'utf8');

    const io = collector();
    expect(await runCli(['build', '-c', configPath], io)).toBe(2);
    expect(io.err[0]).toContain('does not export a config');
  });
});

describe('loadConfigFile', () => {
  it('reports the resolved options and outDir', async () => {
    const dir = await tempDir();
    const configPath = join(dir, 'seo.config.mjs');
    await writeFile(configPath, CONFIG, 'utf8');

    const loaded = await loadConfigFile(configPath);
    expect(loaded.options.site.name).toBe('CLI Test');
    expect(loaded.outDir).toBeUndefined();
  });
});

describe('configLoadHint', () => {
  it('explains the TypeScript case on older Node', () => {
    const hint = configLoadHint('/tmp/seo.config.ts', new Error('Unknown file extension ".ts"'));
    expect(hint).toContain('Node 22.18 or newer');
  });

  it('passes other failures through unchanged', () => {
    expect(configLoadHint('/tmp/seo.config.mjs', new Error('boom'))).toBe('boom');
    expect(configLoadHint('/tmp/seo.config.ts', new Error('SyntaxError: unexpected token'))).toBe(
      'SyntaxError: unexpected token',
    );
  });

  it('stringifies non-Error values', () => {
    expect(configLoadHint('/tmp/x.mjs', 'plain')).toBe('plain');
  });
});

describe('check', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? '/';
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      if (url === '/good') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(
          `<!doctype html><title>Good page title here</title>
           <meta name="description" content="A description that is long enough to pass the check.">
           <link rel="canonical" href="${origin}/good">
           <link rel="alternate" hreflang="en" href="${origin}/good">
           <link rel="alternate" hreflang="x-default" href="${origin}/good">
           <meta property="og:image" content="${origin}/og.jpg">`,
        );
        return;
      }
      if (url === '/bad') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(`<!doctype html><title>Bad</title><link rel="canonical" href="/relative">`);
        return;
      }
      if (url === '/robots.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
        return;
      }
      if (url === '/sitemap.xml') {
        response.writeHead(200, { 'content-type': 'application/xml' });
        response.end(
          `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/good</loc></url><url><loc>${origin}/bad</loc></url></urlset>`,
        );
        return;
      }
      if (url === '/llms.txt') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end('# CLI Test\n\n> Testing.\n');
        return;
      }
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('missing');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it('reports a clean page with exit code 0', async () => {
    const io = collector();
    const code = await runCli(['check', `${base}/good`], io);
    expect(code).toBe(0);
    expect(io.out.join('\n')).toContain('canonical:');
    expect(io.out.join('\n')).toContain('robotsTxt: ok');
  });

  it('exits 1 when the page has errors', async () => {
    const io = collector();
    const code = await runCli(['check', `${base}/bad`], io);
    expect(code).toBe(1);
    expect(io.out.join('\n')).toContain('ERROR RELATIVE_CANONICAL');
  });

  it('prints JSON when asked', async () => {
    const io = collector();
    await runCli(['check', `${base}/good`, '--json'], io);
    const report = JSON.parse(io.out.join('\n')) as { page: { status: number }; issues: unknown[] };
    expect(report.page.status).toBe(200);
    expect(Array.isArray(report.issues)).toBe(true);
  });

  it('skips the site files with --no-site-files', async () => {
    const io = collector();
    await runCli(['check', `${base}/good`, '--no-site-files', '--json'], io);
    const report = JSON.parse(io.out.join('\n')) as { files: Record<string, unknown> };
    expect(report.files).toEqual({});
  });

  it('adds https:// to a bare host', async () => {
    const html = `<!doctype html><title>A page title that is long enough</title>
      <meta name="description" content="A description long enough for the check to accept it.">
      <link rel="canonical" href="https://127.0.0.1:1/">
      <meta property="og:image" content="https://127.0.0.1:1/og.jpg">`;
    const io = collector();
    const code = await runCli(['check', '127.0.0.1:1', '--no-site-files'], io, {
      fetch: async () => new Response(html, { status: 200 }),
    });
    expect(code).toBe(0);
    expect(io.out.join('\n')).toContain('https://127.0.0.1:1');
  });

  it('accepts a timeout flag', async () => {
    const io = collector();
    const code = await runCli(['check', `${base}/good`, '--timeout', '5000', '--no-site-files'], io);
    expect(code).toBe(0);
  });

  it('exits 2 without a URL', async () => {
    const io = collector();
    expect(await runCli(['check'], io)).toBe(2);
    expect(io.err[0]).toContain('check needs a URL');
  });

  it('exits 2 when the fetch fails', async () => {
    const io = collector();
    const code = await runCli(['check', 'https://nope.example'], io, {
      fetch: async () => {
        throw new Error('getaddrinfo ENOTFOUND nope.example');
      },
    });
    expect(code).toBe(2);
    expect(io.err[0]).toContain('could not fetch');
  });

  it('exits 2 when parseArgs rejects the flags', async () => {
    const io = collector();
    expect(await runCli(['check', `${base}/good`, '--nonsense'], io)).toBe(2);
    expect(io.err[0]).toContain('seoforge:');
  });
});
