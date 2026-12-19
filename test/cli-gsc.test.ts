import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli, type CliIo } from '../src/cli.js';

function collector(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
}

const env = { ...process.env };

beforeEach(() => {
  process.env.GSC_CLIENT_ID = 'id';
  process.env.GSC_CLIENT_SECRET = 'secret';
  process.env.GSC_REFRESH_TOKEN = 'refresh';
});

afterEach(() => {
  process.env = { ...env };
});

const queryRow = (keys: string[], clicks: number, impressions: number, position: number) => ({
  keys,
  clicks,
  impressions,
  ctr: impressions > 0 ? clicks / impressions : 0,
  position,
});

function searchConsole(queries: unknown[], pages: unknown[]) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/token')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    const request = init?.body ? (JSON.parse(String(init.body)) as { dimensions?: string[] }) : {};
    const rows = request.dimensions?.[0] === 'page' ? pages : queries;
    return new Response(JSON.stringify({ rows }));
  }) as unknown as typeof fetch;
}

describe('seoforge gsc', () => {
  it('needs a property', async () => {
    const io = collector();
    expect(await runCli(['gsc'], io)).toBe(2);
    expect(io.err.join('\n')).toContain('needs --property');
  });

  it('checks the day window', async () => {
    const io = collector();
    expect(await runCli(['gsc', '--property', 'https://a.example/', '--days', '0'], io)).toBe(2);
    expect(await runCli(['gsc', '--property', 'https://a.example/', '--days', 'nope'], io)).toBe(2);
    expect(io.err.join('\n')).toContain('--days must be between 1 and 480');
  });

  it('explains the credentials it needs', async () => {
    delete process.env.GSC_CLIENT_SECRET;
    const io = collector();
    expect(await runCli(['gsc', '--property', 'https://a.example/'], io)).toBe(2);
    expect(io.err.join('\n')).toContain('GSC_CLIENT_ID, GSC_CLIENT_SECRET and GSC_REFRESH_TOKEN');
  });

  it('prints a summary, the opportunities and the top pages', async () => {
    const io = collector();
    const fetchImpl = searchConsole(
      [queryRow(['coffee cairo'], 3, 900, 12.4), queryRow(['harbor lane'], 40, 500, 2)],
      [queryRow(['https://a.example/menu'], 25, 400, 3)],
    );

    expect(await runCli(['gsc', '--property', 'https://a.example/', '--limit', '5'], io, { fetch: fetchImpl })).toBe(0);
    const text = io.out.join('\n');
    expect(text).toContain('https://a.example/');
    expect(text).toContain('43 clicks from 1400 impressions');
    expect(text).toContain('[striking-distance]');
    expect(text).toContain('Top pages:');
    expect(text).toContain('https://a.example/menu');
  });

  it('says so when nothing is close to page one', async () => {
    const io = collector();
    const fetchImpl = searchConsole([queryRow(['deep'], 0, 500, 60)], []);
    expect(await runCli(['gsc', '-p', 'https://a.example/'], io, { fetch: fetchImpl })).toBe(0);
    expect(io.out.join('\n')).toContain('Nothing in striking distance');
    expect(io.out.join('\n')).not.toContain('Top pages:');
  });

  it('falls back to ten when --limit is not a number', async () => {
    const io = collector();
    const fetchImpl = searchConsole([queryRow(['a'], 1, 100, 12)], []);
    expect(await runCli(['gsc', '--property', 'https://a.example/', '--limit', 'lots'], io, { fetch: fetchImpl })).toBe(0);
    expect(io.out.join('\n')).toContain('[striking-distance]');
  });

  it('orders the top pages by clicks', async () => {
    const io = collector();
    const fetchImpl = searchConsole(
      [],
      [queryRow(['https://a.example/quiet'], 1, 20, 9), queryRow(['https://a.example/loud'], 30, 400, 3)],
    );
    expect(await runCli(['gsc', '--property', 'https://a.example/'], io, { fetch: fetchImpl })).toBe(0);
    const text = io.out.join('\n');
    expect(text.indexOf('https://a.example/loud')).toBeLessThan(text.indexOf('https://a.example/quiet'));
  });

  it('copes with a page row that has no URL', async () => {
    const io = collector();
    const fetchImpl = searchConsole([], [{ keys: [], clicks: 5, impressions: 50, ctr: 0.1, position: 4 }]);
    expect(await runCli(['gsc', '--property', 'https://a.example/'], io, { fetch: fetchImpl })).toBe(0);
    expect(io.out.join('\n')).toContain('5 clicks  50 impressions');
  });

  it('prints JSON with --json', async () => {
    const io = collector();
    const fetchImpl = searchConsole([queryRow(['coffee cairo'], 3, 900, 12.4)], [queryRow(['https://a.example/'], 3, 900, 12)]);
    expect(await runCli(['gsc', '--property', 'https://a.example/', '--json'], io, { fetch: fetchImpl })).toBe(0);

    const parsed = JSON.parse(io.out.join('\n'));
    expect(parsed.property).toBe('https://a.example/');
    expect(parsed.summary.clicks).toBe(3);
    expect(parsed.opportunities[0].kind).toBe('striking-distance');
    expect(parsed.topPages[0].keys[0]).toBe('https://a.example/');
    expect(parsed.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('passes a custom endpoint through', async () => {
    const io = collector();
    const urls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      return url.includes('/token') ? new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 })) : new Response('{"rows":[]}');
    }) as unknown as typeof fetch;

    expect(await runCli(['gsc', '--property', 'https://a.example/', '--endpoint', 'https://proxy.example'], io, { fetch: fetchImpl })).toBe(0);
    expect(urls.some((url) => url.startsWith('https://proxy.example/webmasters/'))).toBe(true);
  });

  it('reports a refused request', async () => {
    const io = collector();
    const fetchImpl = (async (input: string | URL | Request) =>
      String(input).includes('/token') ? new Response('{"access_token":"tok","expires_in":3600}') : new Response('forbidden', { status: 403 })) as unknown as typeof fetch;

    expect(await runCli(['gsc', '--property', 'https://a.example/'], io, { fetch: fetchImpl })).toBe(1);
    expect(io.err.join('\n')).toContain('Search Console returned 403');
  });

  it('reports a network failure', async () => {
    const io = collector();
    const fetchImpl = (async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    }) as unknown as typeof fetch;

    expect(await runCli(['gsc', '--property', 'https://a.example/'], io, { fetch: fetchImpl })).toBe(1);
    expect(io.err.join('\n')).toContain('ENOTFOUND');
  });

  it('is listed in help under both names', async () => {
    const io = collector();
    expect(await runCli(['help'], io)).toBe(0);
    expect(io.out.join('\n')).toContain('gsc --property <url>');
  });
});
