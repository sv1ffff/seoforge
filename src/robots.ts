import type { RobotsGroup, RobotsOptions } from './types.js';
import { aiCrawlerGroups } from './ai-crawlers.js';

export interface RobotsBuildOptions extends RobotsOptions {
  /** Site origin, used for the header comment. */
  siteUrl?: string;
}

const DEFAULT_RULES: RobotsGroup[] = [{ userAgent: '*', allow: ['/'] }];

function normalizePaths(paths: string[] | undefined): string[] {
  if (!paths) return [];
  return paths.map((path) => (path.startsWith('/') || path === '' ? path : `/${path}`));
}

function renderGroup(group: RobotsGroup): string[] {
  const agents = Array.isArray(group.userAgent) ? group.userAgent : [group.userAgent];
  const lines: string[] = agents.map((agent) => `User-agent: ${agent}`);

  const disallow = normalizePaths(group.disallow);
  const allow = normalizePaths(group.allow);

  // An empty Disallow is the conventional way of saying "nothing is blocked".
  if (disallow.length === 0 && allow.length > 0) {
    for (const path of allow) lines.push(`Allow: ${path}`);
  } else {
    if (allow.length === 0 && disallow.length === 0) lines.push('Disallow:');
    for (const path of allow) lines.push(`Allow: ${path}`);
    for (const path of disallow) lines.push(`Disallow: ${path}`);
  }

  if (group.crawlDelay !== undefined) lines.push(`Crawl-delay: ${group.crawlDelay}`);
  return lines;
}

export interface RobotsResult {
  text: string;
  /** Crawler names a custom `ai` map mentioned that are not in the known list. */
  unknownAgents: string[];
}

/**
 * Builds a robots.txt. AI crawler groups come first so they are easy to audit,
 * then everyone else, then the sitemap references.
 */
export function buildRobotsWithMeta(options: RobotsBuildOptions = {}): RobotsResult {
  const blocks: string[][] = [];
  const { groups: aiGroups, unknownAgents } = aiCrawlerGroups(options.ai);

  if (options.comments !== false && options.siteUrl) {
    blocks.push([`# robots.txt for ${options.siteUrl}`]);
  }

  if (aiGroups.length > 0) {
    if (options.comments !== false) {
      blocks.push([
        '# AI crawlers',
        ...(options.ai === 'deny-training'
          ? ['# training crawlers blocked, search and user-request fetchers allowed']
          : []),
      ]);
    }
    for (const group of aiGroups) blocks.push(renderGroup(group));
  }

  const rules = options.rules ?? DEFAULT_RULES;
  for (const group of rules) blocks.push(renderGroup(group));

  const trailers: string[] = [];
  for (const sitemap of options.sitemaps ?? []) trailers.push(`Sitemap: ${sitemap}`);
  if (options.host) trailers.push(`Host: ${options.host}`);
  if (trailers.length > 0) blocks.push(trailers);

  const text = blocks.map((block) => block.join('\n')).join('\n\n') + '\n';
  return { text, unknownAgents };
}

export function buildRobots(options: RobotsBuildOptions = {}): string {
  return buildRobotsWithMeta(options).text;
}
