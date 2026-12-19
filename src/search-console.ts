export const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const SEARCH_CONSOLE_ENDPOINT = 'https://searchconsole.googleapis.com';

export interface SearchConsoleCredentials {
  /** OAuth client id from your own Google Cloud project. */
  clientId: string;
  /** The matching client secret. */
  clientSecret: string;
  /** A refresh token for the `webmasters.readonly` or `webmasters` scope. */
  refreshToken: string;
}

export interface SearchConsoleOptions extends SearchConsoleCredentials {
  /** Replace the global fetch, for tests or a proxy. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Override the API root, for a proxy or a test. */
  endpoint?: string;
  /** Override the token endpoint, for a proxy or a test. */
  tokenEndpoint?: string;
}

export type SearchDimension = 'query' | 'page' | 'country' | 'device' | 'date' | 'searchAppearance';

export interface SearchAnalyticsQuery {
  /** Inclusive, `YYYY-MM-DD`. */
  startDate: string;
  /** Inclusive, `YYYY-MM-DD`. */
  endDate: string;
  dimensions?: SearchDimension[];
  /** Max 25,000. Default 1000. */
  rowLimit?: number;
  startRow?: number;
  type?: 'web' | 'image' | 'video' | 'news' | 'discover' | 'googleNews';
  /** Filter on one dimension, such as `query` containing `coffee`. */
  filters?: Array<{ dimension: SearchDimension; operator?: 'contains' | 'equals' | 'notContains' | 'notEquals'; expression: string }>;
}

export interface SearchAnalyticsRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface SearchAnalyticsResponse {
  rows: SearchAnalyticsRow[];
  responseAggregationType?: string;
}

export interface UrlInspectionResult {
  /** The URL that was inspected. */
  url: string;
  verdict: string;
  coverageState?: string;
  robotsTxtState?: string;
  indexingState?: string;
  pageFetchState?: string;
  lastCrawlTime?: string;
  crawledAs?: string;
  googleCanonical?: string;
  userCanonical?: string;
  sitemaps?: string[];
}

export interface SitemapEntry {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  isSitemapsIndex?: boolean;
  warnings?: string;
  errors?: string;
}

export interface SearchConsoleClient {
  /** Search Analytics rows for one property. */
  query(property: string, params: SearchAnalyticsQuery): Promise<SearchAnalyticsResponse>;
  /** What Google knows about one URL: indexed or not, and why. */
  inspect(url: string, options?: { property?: string; languageCode?: string }): Promise<UrlInspectionResult>;
  /** Sitemaps Google has on file for a property. */
  listSitemaps(property: string): Promise<SitemapEntry[]>;
  /** Tells Google about a sitemap. Resolves when it was accepted. */
  submitSitemap(property: string, sitemapUrl: string): Promise<void>;
}

export class SearchConsoleError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(message: string, status: number, body: string) {
    super(message);
    this.name = 'SearchConsoleError';
    this.status = status;
    this.body = body;
  }
}

function required(value: string | undefined, name: string): string {
  if (!value || value.trim() === '') {
    throw new SearchConsoleError(`seoforge: ${name} is required for Search Console. Create an OAuth client in your own Google Cloud project and pass the three values in.`, 0, '');
  }
  return value;
}

/** Exchanges the refresh token for an access token. */
export async function fetchAccessToken(
  credentials: SearchConsoleCredentials,
  options: { fetch?: typeof fetch; tokenEndpoint?: string; timeoutMs?: number } = {},
): Promise<{ accessToken: string; expiresIn: number }> {
  const call = options.fetch ?? fetch;
  const body = new URLSearchParams({
    client_id: required(credentials.clientId, 'clientId'),
    client_secret: required(credentials.clientSecret, 'clientSecret'),
    refresh_token: required(credentials.refreshToken, 'refreshToken'),
    grant_type: 'refresh_token',
  });

  const response = await call(options.tokenEndpoint ?? TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new SearchConsoleError(`seoforge: Google refused the refresh token (${response.status}). Check the client id, the secret and the scopes on the token.`, response.status, text);
  }

  let parsed: { access_token?: string; expires_in?: number };
  try {
    parsed = JSON.parse(text) as { access_token?: string; expires_in?: number };
  } catch {
    throw new SearchConsoleError('seoforge: the token endpoint did not return JSON.', response.status, text);
  }

  if (!parsed.access_token) {
    throw new SearchConsoleError('seoforge: the token response had no access_token.', response.status, text);
  }

  return { accessToken: parsed.access_token, expiresIn: parsed.expires_in ?? 3600 };
}

/**
 * A Search Console client that uses your own Google Cloud OAuth client. Nothing
 * is sent anywhere except Google, and no credentials ship with this package:
 * you create the OAuth client once and keep the refresh token in an env var.
 *
 * ```ts
 * const gsc = createSearchConsoleClient({
 *   clientId: process.env.GSC_CLIENT_ID!,
 *   clientSecret: process.env.GSC_CLIENT_SECRET!,
 *   refreshToken: process.env.GSC_REFRESH_TOKEN!,
 * });
 * const rows = await gsc.query('https://harborlane.example/', {
 *   startDate: '2026-11-01',
 *   endDate: '2026-11-28',
 *   dimensions: ['query'],
 *   rowLimit: 25,
 * });
 * ```
 */
export function createSearchConsoleClient(options: SearchConsoleOptions): SearchConsoleClient {
  const call = options.fetch ?? fetch;
  const endpoint = (options.endpoint ?? SEARCH_CONSOLE_ENDPOINT).replace(/\/+$/, '');
  let cached: { accessToken: string; expiresAt: number } | undefined;

  const token = async (): Promise<string> => {
    if (cached && cached.expiresAt > Date.now()) return cached.accessToken;
    const fresh = await fetchAccessToken(options, {
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(options.tokenEndpoint ? { tokenEndpoint: options.tokenEndpoint } : {}),
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    });
    cached = { accessToken: fresh.accessToken, expiresAt: Date.now() + Math.max(0, fresh.expiresIn - 60) * 1000 };
    return cached.accessToken;
  };

  const request = async (path: string, init: { method?: string; body?: string } = {}): Promise<unknown> => {
    const accessToken = await token();
    const response = await call(`${endpoint}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
      ...(init.body ? { body: init.body } : {}),
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new SearchConsoleError(`seoforge: Search Console returned ${response.status} for ${path}.`, response.status, text);
    }
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      throw new SearchConsoleError(`seoforge: Search Console returned something that is not JSON for ${path}.`, response.status, text);
    }
  };

  return {
    async query(property, params) {
      const payload: Record<string, unknown> = {
        startDate: params.startDate,
        endDate: params.endDate,
        dimensions: params.dimensions ?? ['query'],
        rowLimit: params.rowLimit ?? 1000,
      };
      if (params.startRow !== undefined) payload.startRow = params.startRow;
      if (params.type) payload.type = params.type;
      if (params.filters?.length) {
        payload.dimensionFilterGroups = [
          {
            filters: params.filters.map((filter) => ({
              dimension: filter.dimension,
              operator: filter.operator ?? 'contains',
              expression: filter.expression,
            })),
          },
        ];
      }

      const data = (await request(`/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })) as SearchAnalyticsResponse;

      return { rows: data.rows ?? [], ...(data.responseAggregationType ? { responseAggregationType: data.responseAggregationType } : {}) };
    },

    async inspect(url, inspectOptions = {}) {
      const data = (await request('/v1/urlInspection/index:inspect', {
        method: 'POST',
        body: JSON.stringify({
          inspectionUrl: url,
          ...(inspectOptions.property ? { siteUrl: inspectOptions.property } : {}),
          ...(inspectOptions.languageCode ? { languageCode: inspectOptions.languageCode } : {}),
        }),
      })) as { inspectionResult?: { indexStatusResult?: Record<string, string> } };

      const status = data.inspectionResult?.indexStatusResult ?? {};
      return {
        url,
        verdict: status.verdict ?? 'VERDICT_UNSPECIFIED',
        ...(status.coverageState ? { coverageState: status.coverageState } : {}),
        ...(status.robotsTxtState ? { robotsTxtState: status.robotsTxtState } : {}),
        ...(status.indexingState ? { indexingState: status.indexingState } : {}),
        ...(status.pageFetchState ? { pageFetchState: status.pageFetchState } : {}),
        ...(status.lastCrawlTime ? { lastCrawlTime: status.lastCrawlTime } : {}),
        ...(status.crawledAs ? { crawledAs: status.crawledAs } : {}),
        ...(status.googleCanonical ? { googleCanonical: status.googleCanonical } : {}),
        ...(status.userCanonical ? { userCanonical: status.userCanonical } : {}),
        ...(status.sitemaps ? { sitemaps: status.sitemaps.split(/\s+/).filter(Boolean) } : {}),
      };
    },

    async listSitemaps(property) {
      const data = (await request(`/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps`)) as { sitemap?: SitemapEntry[] };
      return data.sitemap ?? [];
    },

    async submitSitemap(property, sitemapUrl) {
      await request(`/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(sitemapUrl)}`, { method: 'PUT' });
    },
  };
}

export interface PerformanceSummary {
  clicks: number;
  impressions: number;
  /** Click-through rate as a fraction, so 0.042 is 4.2%. */
  ctr: number;
  /** Impression-weighted average position. */
  position: number;
  rows: number;
}

/** Totals for a set of rows. */
export function summarizePerformance(rows: SearchAnalyticsRow[]): PerformanceSummary {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const weighted = rows.reduce((sum, row) => sum + row.position * row.impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    position: impressions > 0 ? weighted / impressions : 0,
    rows: rows.length,
  };
}

export type OpportunityKind = 'striking-distance' | 'weak-ctr' | 'low-impressions';

export interface Opportunity {
  kind: OpportunityKind;
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  /** What to do about it, in plain words. */
  advice: string;
}

export interface OpportunityOptions {
  /** Positions above this and below `maxPosition` count as striking distance. Default 11. */
  minPosition?: number;
  /** Default 20. */
  maxPosition?: number;
  /** Ignore rows with fewer impressions than this. Default 50. */
  minImpressions?: number;
  /** CTR below this fraction, at position 10 or better, counts as weak. Default 0.02. */
  weakCtr?: number;
  /** How many to return. Default 10. */
  limit?: number;
}

/**
 * Turns Search Analytics rows into the few things worth doing next: queries
 * sitting just off page one, queries ranking well that nobody clicks, and
 * queries with almost no impressions to show for their position.
 */
export function findOpportunities(rows: SearchAnalyticsRow[], options: OpportunityOptions = {}): Opportunity[] {
  const minPosition = options.minPosition ?? 11;
  const maxPosition = options.maxPosition ?? 20;
  const minImpressions = options.minImpressions ?? 50;
  const weakCtr = options.weakCtr ?? 0.02;
  const limit = options.limit ?? 10;

  const found: Opportunity[] = [];
  for (const row of rows) {
    if (row.impressions < minImpressions) continue;
    const key = row.keys[0] ?? '';
    if (row.position >= minPosition && row.position <= maxPosition) {
      found.push({
        kind: 'striking-distance',
        key,
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: row.ctr,
        position: row.position,
        advice: `Ranking ${row.position.toFixed(1)} for "${key}". A better title, a clearer answer near the top and a link from a related page usually move this onto page one.`,
      });
      continue;
    }
    if (row.position <= 10 && row.ctr < weakCtr) {
      found.push({
        kind: 'weak-ctr',
        key,
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: row.ctr,
        position: row.position,
        advice: `Ranking ${row.position.toFixed(1)} for "${key}" but only ${(row.ctr * 100).toFixed(1)}% of people click. Rewrite the title and description to say what the page answers.`,
      });
    }
  }

  return found.sort((a, b) => b.impressions - a.impressions).slice(0, limit);
}
