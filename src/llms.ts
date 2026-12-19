import type { AiPolicySummary } from './ai-crawlers.js';
import type { LlmsOptions, LlmsPage, LlmsSection, RouteEntry, SiteInfo } from './types.js';
import { resolveUrl, toIsoDate } from './url.js';

export interface LlmsBuildOptions {
  site: SiteInfo;
  routes?: RouteEntry[];
  llms?: LlmsOptions;
  /** Set by buildSeo from `robots.ai` when `llms.crawlerPolicy` is on. */
  crawlerPolicy?: AiPolicySummary;
}

function crawlerPolicyLines(policy: AiPolicySummary): string[] {
  const lines: string[] = ['', '## Crawler policy', ''];
  if (policy.allowed.length > 0) lines.push(`- Allowed: ${policy.allowed.join(', ')}`);
  if (policy.denied.length > 0) lines.push(`- Blocked: ${policy.denied.join(', ')}`);
  for (const rule of policy.custom) {
    const parts = [
      ...(rule.allow.length > 0 ? [`allow ${rule.allow.join(', ')}`] : []),
      ...(rule.disallow.length > 0 ? [`disallow ${rule.disallow.join(', ')}`] : []),
    ];
    lines.push(`- ${rule.agent}: ${parts.join('; ') || 'no path rules'}`);
  }
  return lines;
}

/** Routes to llms pages. Pages without a title are dropped unless asked for. */
export function pagesFromRoutes(site: SiteInfo, routes: RouteEntry[], includeUntitled = false): LlmsPage[] {
  const pages: LlmsPage[] = [];
  for (const route of routes) {
    if (route.exclude) continue;
    const title = route.title?.trim();
    if (!title && !includeUntitled) continue;
    pages.push({
      title: title || route.url,
      url: resolveUrl(site.url, route.url),
      ...(route.description ? { description: route.description } : {}),
      ...(route.content ? { content: route.content } : {}),
      ...(route.lastmod ? { lastUpdated: route.lastmod } : {}),
      ...(route.section ? { section: route.section } : {}),
    });
  }
  return pages;
}

function groupSections(pages: LlmsPage[]): LlmsSection[] {
  const order: string[] = [];
  const buckets = new Map<string, LlmsPage[]>();
  for (const page of pages) {
    const name = page.section?.trim() || 'Pages';
    if (!buckets.has(name)) {
      buckets.set(name, []);
      order.push(name);
    }
    buckets.get(name)!.push(page);
  }
  return order.map((name) => ({ name, pages: buckets.get(name)! }));
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function linkLabel(value: string): string {
  return oneLine(value).replace(/([[\]])/g, '\\$1');
}

function renderLink(page: LlmsPage): string {
  const note = page.description ? `: ${oneLine(page.description)}` : '';
  return `- [${linkLabel(page.title)}](${page.url})${note}`;
}

function resolveSections(options: LlmsBuildOptions): LlmsSection[] {
  if (options.llms?.sections) {
    return options.llms.sections.map((section) => ({
      name: section.name,
      pages: section.pages.map((page) => ({ ...page, url: resolveUrl(options.site.url, page.url) })),
    }));
  }
  const pages = pagesFromRoutes(options.site, options.routes ?? [], options.llms?.includeUntitled ?? false);
  return groupSections(pages);
}

function header(options: LlmsBuildOptions): string[] {
  const { site } = options;
  const lines: string[] = [`# ${oneLine(site.name)}`];
  const summary = options.llms?.summary ?? site.description;
  if (summary) {
    lines.push('', `> ${oneLine(summary)}`);
  }
  const details = options.llms?.details?.trim();
  if (details) lines.push('', details);
  return lines;
}

/**
 * Builds an llms.txt: a markdown index of the pages that are worth reading,
 * in the shape described at llmstxt.org.
 */
export function buildLlmsTxt(options: LlmsBuildOptions): string {
  const lines = header(options);
  const sections = resolveSections(options);

  for (const section of sections) {
    if (section.pages.length === 0) continue;
    lines.push('', `## ${oneLine(section.name)}`, '');
    for (const page of section.pages) lines.push(renderLink(page));
  }

  if (options.llms?.crawlerPolicy && options.crawlerPolicy) lines.push(...crawlerPolicyLines(options.crawlerPolicy));

  return `${lines.join('\n')}\n`;
}

/**
 * Builds llms-full.txt: the same header, then every page with its full text.
 * Pages with a `content` field get it inlined; the rest fall back to their
 * description so the file never contains empty entries.
 */
export function buildLlmsFullTxt(options: LlmsBuildOptions): string {
  const lines = header(options);
  const sections = resolveSections(options);

  for (const section of sections) {
    if (section.pages.length === 0) continue;
    lines.push('', '---', '', `## ${oneLine(section.name)}`);
    for (const page of section.pages) {
      const updated = toIsoDate(page.lastUpdated);
      lines.push('', `### [${linkLabel(page.title)}](${page.url})`);
      if (updated) lines.push('', `Last updated: ${updated}`);
      if (page.description) lines.push('', oneLine(page.description));
      if (page.content) lines.push('', page.content.trim());
    }
  }

  if (options.llms?.crawlerPolicy && options.crawlerPolicy) lines.push('', '---', ...crawlerPolicyLines(options.crawlerPolicy));

  return `${lines.join('\n')}\n`;
}
