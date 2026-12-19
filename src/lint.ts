import type { AuditIssue, PageAudit } from './audit/types.js';
import { countWords, jsonLdTypes, parseDocument } from './audit/parse.js';
import { evaluatePage } from './audit/rules.js';
import { runPlugins, type SeoPlugin } from './plugins.js';

export interface LintOptions {
  /** URL the HTML will be served at, used for the canonical check. */
  url?: string;
  /** Status the page will answer with. Default 200. */
  status?: number;
  /** Your own rules, run after the built-in ones. */
  plugins?: SeoPlugin[];
}

/**
 * Runs the page rules against an HTML string, without fetching anything. This
 * is the same set the audit uses, so a warning here and a finding there mean
 * the same thing.
 *
 * ```ts
 * lintHtml('<html><head><title>Pricing</title></head></html>', { url: '/pricing' });
 * ```
 */
export function lintHtml(html: string, options: LintOptions = {}): AuditIssue[] {
  const given = options.url ?? '/';
  const url = /^https?:\/\//i.test(given) ? given : `http://localhost${given.startsWith('/') ? '' : '/'}${given}`;
  const document = parseDocument(html, url);

  const page: PageAudit = {
    url,
    finalUrl: url,
    status: options.status ?? 200,
    depth: 0,
    contentType: 'text/html',
    redirects: 0,
    wordCount: countWords(html),
    alternates: document.alternates,
    h1: document.h1,
    headings: document.headings,
    hasMain: document.hasMain,
    emptyLinks: document.emptyLinks,
    unlabelledInputs: document.unlabelledInputs,
    keywords: document.keywords,
    linkedUrls: document.linkedUrls,
    images: document.images,
    links: { internal: document.links.length, external: document.externalLinks.length },
    jsonLdTypes: jsonLdTypes(document.jsonLd),
    jsonLdBlocks: document.jsonLd,
    noindex: document.noindex,
    issues: [],
    ...(document.title ? { title: document.title } : {}),
    ...(document.description ? { description: document.description } : {}),
    ...(document.canonical ? { canonical: document.canonical } : {}),
    ...(document.lang ? { lang: document.lang } : {}),
    ...(document.viewport ? { viewport: document.viewport } : {}),
    ...(document.robotsMeta ? { robotsMeta: document.robotsMeta } : {}),
    ...(document.ogTitle ? { ogTitle: document.ogTitle } : {}),
    ...(document.ogImage ? { ogImage: document.ogImage } : {}),
    ...(document.twitterCard ? { twitterCard: document.twitterCard } : {}),
  };

  const issues = evaluatePage(page);
  return [...issues, ...runPlugins(options.plugins, { page, html })];
}

/** The findings as short lines, for a dev server or a test assertion. */
export function formatLint(issues: AuditIssue[]): string[] {
  return issues.map((issue) => `${issue.severity} ${issue.code}: ${issue.message}`);
}
