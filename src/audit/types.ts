import type { IssueSeverity } from '../types.js';

export type AuditCategory =
  | 'crawlability'
  | 'indexability'
  | 'structured-data'
  | 'content'
  | 'social'
  | 'answer-readiness';

export const AUDIT_CATEGORIES: readonly AuditCategory[] = [
  'crawlability',
  'indexability',
  'structured-data',
  'content',
  'social',
  'answer-readiness',
];

export const CATEGORY_MAX: Record<AuditCategory, number> = {
  crawlability: 20,
  indexability: 25,
  'structured-data': 15,
  content: 20,
  social: 10,
  'answer-readiness': 10,
};

export interface AuditIssue {
  code: string;
  category: AuditCategory;
  severity: IssueSeverity;
  message: string;
  /** What to change, in plain words. */
  fix: string;
  /** Pages the issue was seen on. Empty for site-wide problems. */
  pages: string[];
  /** Number of affected pages, for site-wide problems. */
  count: number;
}

/** How the audited origin is judged. */
export interface OriginProfile {
  /**
   * production: the real, public, https origin.
   * local: loopback, a private address or a reserved name, so a dev server.
   * http: plain HTTP on a public host.
   */
  kind: 'production' | 'local' | 'http';
  /** Absolute URLs are compared on the path and query, not the origin. */
  pathOnly: boolean;
  /** What was relaxed and why, in one sentence for the report. */
  note?: string;
}

export interface PageAudit {
  url: string;
  finalUrl: string;
  status: number;
  depth: number;
  contentType: string;
  redirects: number;
  wordCount: number;
  title?: string;
  description?: string;
  canonical?: string;
  lang?: string;
  viewport?: string;
  robotsMeta?: string;
  alternates: Record<string, string>;
  ogTitle?: string;
  ogImage?: string;
  twitterCard?: string;
  h1: string[];
  /** Every heading, in document order. */
  headings: Array<{ level: number; text: string }>;
  hasMain: boolean;
  emptyLinks: number;
  unlabelledInputs: number;
  /** The words the page is about, most distinctive first. */
  keywords: string[];
  /** Internal URLs the page links to. */
  linkedUrls: string[];
  images: { total: number; missingAlt: number };
  links: { internal: number; external: number };
  jsonLdTypes: string[];
  jsonLdBlocks: unknown[];
  noindex: boolean;
  issues: AuditIssue[];
}

export interface AuditOptions {
  /** Pages to crawl. Default 25. */
  maxPages?: number;
  /** Parallel requests. Default 4. */
  concurrency?: number;
  /** Per-request timeout in ms. Default 15000. */
  timeoutMs?: number;
  /** How far from the seed to follow links. Default 3. */
  maxDepth?: number;
  /** Replace the global fetch, for tests or a proxy. */
  fetch?: typeof fetch;
  userAgent?: string;
  /** Extra URLs to audit even when nothing links to them. */
  extraUrls?: string[];
  /** Follow links found on pages. Default true. */
  followLinks?: boolean;
  /** Also request external links once each. Default false. */
  checkExternalLinks?: boolean;
  /** Cap on external link checks. Default 10. */
  maxExternalChecks?: number;
  /** Skip URLs disallowed by robots.txt. Default true. */
  respectRobots?: boolean;
  /** Fetch and check robots.txt, sitemaps and llms.txt. Default true. */
  siteFiles?: boolean;
  /** Your own rules, run over every page the crawl reaches. */
  plugins?: import('../plugins.js').SeoPlugin[];
}

export interface AuditScore {
  total: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  categories: Record<AuditCategory, number>;
  /** Points removed per category, for the report. */
  deductions: Record<AuditCategory, number>;
}

export interface RobotsReport {
  url: string;
  status: number;
  found: boolean;
  sitemaps: string[];
  /** Crawler names with their own group. */
  namedAgents: string[];
  blocksAll: boolean;
}

export interface SitemapReport {
  url: string;
  status: number;
  found: boolean;
  isIndex: boolean;
  children: number;
  urlCount: number;
  /** URLs the sitemap lists that the crawl never reached. */
  unlisted?: number;
}

export interface LlmsReport {
  url: string;
  status: number;
  found: boolean;
  hasTitle: boolean;
  hasSummary: boolean;
  links: number;
}

export interface AuditStats {
  crawled: number;
  ok: number;
  redirects: number;
  errors: number;
  blockedByRobots: number;
  totalWords: number;
  durationMs: number;
}

export interface AuditReport {
  site: { url: string; origin: string; host: string; https: boolean };
  startedAt: string;
  stats: AuditStats;
  pages: PageAudit[];
  siteIssues: AuditIssue[];
  /** Every issue, page and site level, merged by code. */
  issues: AuditIssue[];
  score: AuditScore;
  /** What the run could not judge as written, such as a dev-server origin. */
  notes?: string[];
  robots?: RobotsReport;
  sitemap?: SitemapReport;
  llms?: LlmsReport;
}
