import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SearchConsoleError,
  createSearchConsoleClient,
  fetchAccessToken,
  findOpportunities,
  summarizePerformance,
  type SearchAnalyticsRow,
} from '../src/search-console.js';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

function fakeFetch(handler: (call: Call) => { status?: number; body: string }) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body instanceof URLSearchParams ? init.body.toString() : typeof init?.body === 'string' ? init.body : '',
    };
    calls.push(call);
    const result = handler(call);
    return new Response(result.body, { status: result.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const creds = { clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh' };

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubGlobalFetch(handler: (call: Call) => { status?: number; body: string }) {
  const { impl, calls } = fakeFetch(handler);
  vi.stubGlobal('fetch', impl);
  return calls;
}
const tokenResponse = { body: JSON.stringify({ access_token: 'tok', expires_in: 3600 }) };

describe('fetchAccessToken', () => {
  it('posts the refresh grant and returns the token', async () => {
    const { impl, calls } = fakeFetch(() => tokenResponse);
    const result = await fetchAccessToken(creds, { fetch: impl });
    expect(result).toEqual({ accessToken: 'tok', expiresIn: 3600 });
    expect(calls[0]?.url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.body).toContain('grant_type=refresh_token');
    expect(calls[0]?.body).toContain('client_id=id');
  });

  it('defaults the expiry when Google leaves it out', async () => {
    const { impl } = fakeFetch(() => ({ body: JSON.stringify({ access_token: 'tok' }) }));
    expect((await fetchAccessToken(creds, { fetch: impl })).expiresIn).toBe(3600);
  });

  it('names the missing credential instead of sending a blank one', async () => {
    const { impl } = fakeFetch(() => tokenResponse);
    await expect(fetchAccessToken({ ...creds, clientSecret: '' }, { fetch: impl })).rejects.toThrow(/clientSecret is required/);
    await expect(fetchAccessToken({ ...creds, clientId: undefined as unknown as string }, { fetch: impl })).rejects.toThrow(/clientId is required/);
    await expect(fetchAccessToken({ ...creds, refreshToken: '  ' }, { fetch: impl })).rejects.toThrow(/refreshToken is required/);
  });

  it('uses the global fetch when none is passed in', async () => {
    const calls = stubGlobalFetch(() => tokenResponse);
    expect((await fetchAccessToken(creds)).accessToken).toBe('tok');
    expect(calls).toHaveLength(1);
  });

  it('explains a rejected token', async () => {
    const { impl } = fakeFetch(() => ({ status: 400, body: '{"error":"invalid_grant"}' }));
    const error = await fetchAccessToken(creds, { fetch: impl }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SearchConsoleError);
    expect((error as SearchConsoleError).status).toBe(400);
    expect((error as Error).message).toContain('refused the refresh token');
  });

  it('explains a response that is not JSON', async () => {
    const { impl } = fakeFetch(() => ({ body: '<html>nope</html>' }));
    await expect(fetchAccessToken(creds, { fetch: impl })).rejects.toThrow(/did not return JSON/);
  });

  it('explains a JSON response with no token', async () => {
    const { impl } = fakeFetch(() => ({ body: '{"expires_in":3600}' }));
    await expect(fetchAccessToken(creds, { fetch: impl })).rejects.toThrow(/no access_token/);
  });
});

describe('createSearchConsoleClient', () => {
  it('queries the search analytics endpoint with dimensions and filters', async () => {
    const { impl, calls } = fakeFetch((call) =>
      call.url.includes('/token')
        ? tokenResponse
        : { body: JSON.stringify({ rows: [{ keys: ['coffee cairo'], clicks: 3, impressions: 90, ctr: 0.033, position: 12.5 }] }) },
    );
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    const result = await client.query('https://harborlane.example/', {
      startDate: '2026-11-01',
      endDate: '2026-11-28',
      dimensions: ['query'],
      rowLimit: 25,
      startRow: 10,
      type: 'web',
      filters: [{ dimension: 'country', expression: 'egy', operator: 'contains' }],
    });

    expect(result.rows).toHaveLength(1);
    const request = calls[1]!;
    expect(request.url).toBe('https://searchconsole.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fharborlane.example%2F/searchAnalytics/query');
    expect(request.method).toBe('POST');
    expect(request.headers.authorization).toBe('Bearer tok');
    const body = JSON.parse(request.body);
    expect(body).toMatchObject({ startDate: '2026-11-01', endDate: '2026-11-28', rowLimit: 25, startRow: 10, type: 'web' });
    expect(body.dimensionFilterGroups[0].filters[0]).toEqual({ dimension: 'country', operator: 'contains', expression: 'egy' });
  });

  it('fills in the defaults Google expects', async () => {
    const { impl, calls } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: '{}' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    const result = await client.query('sc-domain:harborlane.example', { startDate: '2026-11-01', endDate: '2026-11-28' });

    expect(result.rows).toEqual([]);
    const body = JSON.parse(calls[1]!.body);
    expect(body.dimensions).toEqual(['query']);
    expect(body.rowLimit).toBe(1000);
    expect(body.dimensionFilterGroups).toBeUndefined();
    expect(body.startRow).toBeUndefined();
    expect(body.type).toBeUndefined();
  });

  it('reuses the access token until it is close to expiring', async () => {
    const { impl, calls } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: '{"rows":[]}' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    await client.query('https://a.example/', { startDate: '2026-11-01', endDate: '2026-11-02' });
    await client.query('https://a.example/', { startDate: '2026-11-01', endDate: '2026-11-02' });
    expect(calls.filter((call) => call.url.includes('/token'))).toHaveLength(1);
  });

  it('fetches a fresh token once the old one is nearly spent', async () => {
    const { impl, calls } = fakeFetch((call) =>
      call.url.includes('/token') ? { body: JSON.stringify({ access_token: `tok${calls.length}`, expires_in: 60 }) } : { body: '{"rows":[]}' },
    );
    // A token with 60 seconds left is inside the refresh window, so it is not reused.
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    await client.query('https://a.example/', { startDate: '2026-11-01', endDate: '2026-11-02' });
    await client.query('https://a.example/', { startDate: '2026-11-01', endDate: '2026-11-02' });
    expect(calls.filter((call) => call.url.includes('/token'))).toHaveLength(2);
  });

  it('inspects a URL and flattens the answer', async () => {
    const { impl, calls } = fakeFetch((call) =>
      call.url.includes('/token')
        ? tokenResponse
        : {
            body: JSON.stringify({
              inspectionResult: {
                indexStatusResult: {
                  verdict: 'PASS',
                  coverageState: 'Submitted and indexed',
                  robotsTxtState: 'ALLOWED',
                  indexingState: 'INDEXING_ALLOWED',
                  pageFetchState: 'SUCCESSFUL',
                  lastCrawlTime: '2026-11-20T10:00:00Z',
                  crawledAs: 'MOBILE',
                  googleCanonical: 'https://harborlane.example/menu',
                  userCanonical: 'https://harborlane.example/menu',
                  sitemaps: 'https://harborlane.example/sitemap.xml https://harborlane.example/news.xml',
                },
              },
            }),
          },
    );
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    const result = await client.inspect('https://harborlane.example/menu', { property: 'https://harborlane.example/', languageCode: 'en' });

    expect(result.verdict).toBe('PASS');
    expect(result.coverageState).toBe('Submitted and indexed');
    expect(result.sitemaps).toEqual(['https://harborlane.example/sitemap.xml', 'https://harborlane.example/news.xml']);
    const body = JSON.parse(calls[1]!.body);
    expect(body).toEqual({ inspectionUrl: 'https://harborlane.example/menu', siteUrl: 'https://harborlane.example/', languageCode: 'en' });
  });

  it('leaves out what Google did not report', async () => {
    const { impl } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: '{"inspectionResult":{}}' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    const result = await client.inspect('https://a.example/');
    expect(result).toEqual({ url: 'https://a.example/', verdict: 'VERDICT_UNSPECIFIED' });
  });

  it('lists sitemaps', async () => {
    const { impl } = fakeFetch((call) =>
      call.url.includes('/token') ? tokenResponse : { body: JSON.stringify({ sitemap: [{ path: 'https://a.example/sitemap.xml', lastSubmitted: '2026-11-01T00:00:00Z' }] }) },
    );
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    expect(await client.listSitemaps('https://a.example/')).toEqual([{ path: 'https://a.example/sitemap.xml', lastSubmitted: '2026-11-01T00:00:00Z' }]);
  });

  it('returns an empty list when Google has no sitemaps', async () => {
    const { impl } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: '{}' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    expect(await client.listSitemaps('https://a.example/')).toEqual([]);
  });

  it('submits a sitemap with PUT', async () => {
    const { impl, calls } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: '' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    await client.submitSitemap('https://a.example/', 'https://a.example/sitemap.xml');
    expect(calls[1]?.method).toBe('PUT');
    expect(calls[1]?.url).toBe('https://searchconsole.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fa.example%2F/sitemaps/https%3A%2F%2Fa.example%2Fsitemap.xml');
  });

  it('reports an API error with its status', async () => {
    const { impl } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { status: 403, body: '{"error":{"code":403}}' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    const error = await client.query('https://a.example/', { startDate: '2026-11-01', endDate: '2026-11-02' }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SearchConsoleError);
    expect((error as SearchConsoleError).status).toBe(403);
    expect((error as Error).message).toContain('Search Console returned 403');
  });

  it('reports a response that is not JSON', async () => {
    const { impl } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: 'not json' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    await expect(client.listSitemaps('https://a.example/')).rejects.toThrow(/not JSON/);
  });

  it('uses the global fetch and passes the token endpoint and timeout through', async () => {
    const calls = stubGlobalFetch((call) => (call.url.includes('/oauth') ? tokenResponse : { body: '{}' }));
    const client = createSearchConsoleClient({ ...creds, tokenEndpoint: 'https://proxy.example/oauth', timeoutMs: 5000 });
    await client.listSitemaps('https://a.example/');
    expect(calls[0]?.url).toBe('https://proxy.example/oauth');
    expect(calls[1]?.url.startsWith('https://searchconsole.googleapis.com/webmasters/')).toBe(true);
  });

  it('defaults a filter operator and carries the aggregation type', async () => {
    const { impl, calls } = fakeFetch((call) =>
      call.url.includes('/token')
        ? tokenResponse
        : { body: JSON.stringify({ rows: [], responseAggregationType: 'byPage' }) },
    );
    const client = createSearchConsoleClient({ ...creds, fetch: impl });
    const result = await client.query('https://a.example/', {
      startDate: '2026-11-01',
      endDate: '2026-11-02',
      filters: [{ dimension: 'query', expression: 'coffee' }],
    });
    expect(JSON.parse(calls[1]!.body).dimensionFilterGroups[0].filters[0].operator).toBe('contains');
    expect(result.responseAggregationType).toBe('byPage');
  });

  it('accepts a custom endpoint without a trailing slash', async () => {
    const { impl, calls } = fakeFetch((call) => (call.url.includes('/token') ? tokenResponse : { body: '{}' }));
    const client = createSearchConsoleClient({ ...creds, fetch: impl, endpoint: 'https://proxy.example/' });
    await client.listSitemaps('https://a.example/');
    expect(calls[1]?.url.startsWith('https://proxy.example/webmasters/')).toBe(true);
  });
});

describe('summarizePerformance', () => {
  const rows: SearchAnalyticsRow[] = [
    { keys: ['a'], clicks: 10, impressions: 100, ctr: 0.1, position: 4 },
    { keys: ['b'], clicks: 2, impressions: 300, ctr: 0.0067, position: 12 },
  ];

  it('adds up clicks and impressions', () => {
    const summary = summarizePerformance(rows);
    expect(summary.clicks).toBe(12);
    expect(summary.impressions).toBe(400);
    expect(summary.ctr).toBeCloseTo(0.03, 5);
    expect(summary.rows).toBe(2);
  });

  it('weights position by impressions', () => {
    expect(summarizePerformance(rows).position).toBeCloseTo((4 * 100 + 12 * 300) / 400, 5);
  });

  it('handles no rows', () => {
    expect(summarizePerformance([])).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: 0, rows: 0 });
  });
});

describe('findOpportunities', () => {
  const rows: SearchAnalyticsRow[] = [
    { keys: ['just off page one'], clicks: 4, impressions: 800, ctr: 0.005, position: 13.4 },
    { keys: ['page one nobody clicks'], clicks: 1, impressions: 900, ctr: 0.001, position: 3.2 },
    { keys: ['tiny'], clicks: 0, impressions: 3, ctr: 0, position: 14 },
    { keys: ['deep'], clicks: 0, impressions: 500, ctr: 0, position: 45 },
    { keys: ['good'], clicks: 40, impressions: 500, ctr: 0.08, position: 2 },
  ];

  it('finds queries sitting just off page one', () => {
    const found = findOpportunities(rows);
    const striking = found.find((item) => item.kind === 'striking-distance');
    expect(striking?.key).toBe('just off page one');
    expect(striking?.advice).toContain('Ranking 13.4');
  });

  it('finds queries ranking well that nobody clicks', () => {
    const found = findOpportunities(rows);
    const weak = found.find((item) => item.kind === 'weak-ctr');
    expect(weak?.key).toBe('page one nobody clicks');
    expect(weak?.advice).toContain('0.1% of people click');
  });

  it('ignores thin impressions, deep positions and healthy rows', () => {
    const keys = findOpportunities(rows).map((item) => item.key);
    expect(keys).not.toContain('tiny');
    expect(keys).not.toContain('deep');
    expect(keys).not.toContain('good');
  });

  it('sorts by impressions and respects the limit', () => {
    const found = findOpportunities(rows, { limit: 1 });
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe('page one nobody clicks');
  });

  it('takes custom thresholds', () => {
    const found = findOpportunities(rows, { minPosition: 1, maxPosition: 2, minImpressions: 1, weakCtr: 0.5 });
    expect(found.map((item) => item.key)).toEqual(['page one nobody clicks', 'good']);
  });

  it('copes with a row that has no keys', () => {
    const found = findOpportunities([{ keys: [], clicks: 1, impressions: 100, ctr: 0.01, position: 12 }]);
    expect(found[0]?.key).toBe('');
  });

  it('returns nothing for an empty result', () => {
    expect(findOpportunities([])).toEqual([]);
  });
});
