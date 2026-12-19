import type { AiCrawlerPolicy, AiCrawlerRule, RobotsGroup } from './types.js';

export type CrawlerPurpose = 'training' | 'search' | 'user';

export interface AiCrawler {
  /** Token used in `User-agent:`. */
  agent: string;
  /** Who operates it. */
  vendor: string;
  /** What the fetches are used for. */
  purpose: CrawlerPurpose;
  /** Short note for docs and generated comments. */
  note?: string;
}

/**
 * Crawlers that feed AI products. `training` crawlers collect text for model
 * training, `search` crawlers build an index used to answer questions, and
 * `user` crawlers fetch a page only because someone asked for it right then.
 * Blocking the last group usually costs you citations without protecting anything.
 */
export const AI_CRAWLERS: readonly AiCrawler[] = [
  { agent: 'GPTBot', vendor: 'OpenAI', purpose: 'training' },
  { agent: 'OAI-SearchBot', vendor: 'OpenAI', purpose: 'search', note: 'indexes pages for ChatGPT search' },
  { agent: 'ChatGPT-User', vendor: 'OpenAI', purpose: 'user', note: 'fetches a page when a user asks about it' },
  { agent: 'ClaudeBot', vendor: 'Anthropic', purpose: 'training' },
  { agent: 'Claude-SearchBot', vendor: 'Anthropic', purpose: 'search' },
  { agent: 'Claude-User', vendor: 'Anthropic', purpose: 'user' },
  { agent: 'anthropic-ai', vendor: 'Anthropic', purpose: 'training', note: 'legacy token' },
  { agent: 'Google-Extended', vendor: 'Google', purpose: 'training', note: 'does not affect Search' },
  { agent: 'Applebot-Extended', vendor: 'Apple', purpose: 'training' },
  { agent: 'PerplexityBot', vendor: 'Perplexity', purpose: 'search' },
  { agent: 'Perplexity-User', vendor: 'Perplexity', purpose: 'user' },
  { agent: 'CCBot', vendor: 'Common Crawl', purpose: 'training' },
  { agent: 'Bytespider', vendor: 'ByteDance', purpose: 'training' },
  { agent: 'Amazonbot', vendor: 'Amazon', purpose: 'training' },
  { agent: 'meta-externalagent', vendor: 'Meta', purpose: 'training' },
  { agent: 'cohere-ai', vendor: 'Cohere', purpose: 'training' },
  { agent: 'Diffbot', vendor: 'Diffbot', purpose: 'training' },
  { agent: 'YouBot', vendor: 'You.com', purpose: 'search' },
  { agent: 'DuckAssistBot', vendor: 'DuckDuckGo', purpose: 'user' },
  { agent: 'MistralAI-User', vendor: 'Mistral', purpose: 'user' },
  { agent: 'ImagesiftBot', vendor: 'Imagesift', purpose: 'training' },
  { agent: 'Timpibot', vendor: 'Timpi', purpose: 'training' },
  { agent: 'PanguBot', vendor: 'Huawei', purpose: 'training' },
  { agent: 'Ai2Bot', vendor: 'Allen Institute', purpose: 'training' },
  { agent: 'Omgilibot', vendor: 'Webz.io', purpose: 'training' },
];

export const AI_CRAWLER_NAMES: readonly string[] = AI_CRAWLERS.map((crawler) => crawler.agent);

const KNOWN = new Set(AI_CRAWLER_NAMES.map((name) => name.toLowerCase()));

export function isAiCrawler(agent: string): boolean {
  return KNOWN.has(agent.trim().toLowerCase());
}

/** Every crawler a vendor runs, matched on the vendor name, case-insensitively. */
export function crawlersForVendor(vendor: string): AiCrawler[] {
  const wanted = vendor.trim().toLowerCase();
  return AI_CRAWLERS.filter((crawler) => crawler.vendor.toLowerCase() === wanted);
}

/** The vendors this list knows, in the order they first appear. */
export function aiCrawlerVendors(): string[] {
  return [...new Set(AI_CRAWLERS.map((crawler) => crawler.vendor))];
}

/** Crawler tokens by what they do, e.g. every `training` crawler. */
export function crawlersByPurpose(purpose: CrawlerPurpose): string[] {
  return AI_CRAWLERS.filter((crawler) => crawler.purpose === purpose).map((crawler) => crawler.agent);
}

export interface AiCrawlerGroupSet {
  groups: RobotsGroup[];
  /** Set when the policy mentions a crawler this list does not know. */
  unknownAgents: string[];
}

/**
 * Turns a policy into robots.txt groups. Crawlers that share a rule set are
 * grouped, so the file stays readable instead of repeating one rule per bot.
 */
const PRESET_PURPOSES: Record<'deny-training' | 'deny-all', CrawlerPurpose[] | null> = {
  'deny-training': ['training'],
  'deny-all': null,
};

const PRESET_NAMES = ['allow-all', 'deny-training', 'deny-all'] as const;

function presetPolicy(policy: 'deny-training' | 'deny-all'): Record<string, 'allow' | 'deny'> {
  if (!(policy in PRESET_PURPOSES)) {
    throw new Error(
      `seoforge: robots.ai got "${String(policy)}", which is not a policy. Use one of ${PRESET_NAMES.join(', ')}, or an object such as { GPTBot: 'deny', 'Google-Extended': 'allow' }.`,
    );
  }
  const deniedPurposes = PRESET_PURPOSES[policy];
  const map: Record<string, 'allow' | 'deny'> = {};
  for (const crawler of AI_CRAWLERS) {
    const deny = deniedPurposes === null || deniedPurposes.includes(crawler.purpose);
    map[crawler.agent] = deny ? 'deny' : 'allow';
  }
  return map;
}

/**
 * Turns a policy into robots.txt groups. Crawlers that share a rule set are
 * grouped, so the file stays readable instead of repeating one rule per bot.
 */
export function aiCrawlerGroups(policy: AiCrawlerPolicy | undefined): AiCrawlerGroupSet {
  if (!policy || policy === 'allow-all') return { groups: [], unknownAgents: [] };

  const map: Record<string, AiCrawlerRule> = typeof policy === 'string' ? presetPolicy(policy) : policy;
  const allowed: string[] = [];
  const denied: string[] = [];
  const unknownAgents: string[] = [];
  const detailed: RobotsGroup[] = [];

  for (const [key, rule] of Object.entries(map)) {
    const name = key.trim();
    if (!name) continue;

    // A vendor name stands for every crawler that vendor runs.
    const vendor = name === '*' ? [] : crawlersForVendor(name);
    const agents = vendor.length > 0 ? vendor.map((crawler) => crawler.agent) : [name];
    if (vendor.length === 0 && !isAiCrawler(name) && name !== '*') unknownAgents.push(name);

    if (typeof rule === 'object') {
      const group: RobotsGroup = { userAgent: agents };
      if (rule.allow) group.allow = rule.allow;
      if (rule.disallow) group.disallow = rule.disallow;
      if (rule.crawlDelay !== undefined) group.crawlDelay = rule.crawlDelay;
      detailed.push(group);
      continue;
    }

    if (rule === 'deny') denied.push(...agents);
    else allowed.push(...agents);
  }

  const groups: RobotsGroup[] = [];
  if (denied.length > 0) groups.push({ userAgent: denied, disallow: ['/'] });
  if (allowed.length > 0) groups.push({ userAgent: allowed, allow: ['/'] });
  groups.push(...detailed);
  return { groups, unknownAgents };
}

export interface AiPolicySummary {
  allowed: string[];
  denied: string[];
  /** Crawlers with their own path rules. */
  custom: Array<{ agent: string; allow: string[]; disallow: string[] }>;
}

/**
 * The same policy as a plain list, for the places that describe it in words
 * instead of robots.txt: the generated llms.txt, the README, a report.
 */
export function aiPolicySummary(policy: AiCrawlerPolicy | undefined): AiPolicySummary {
  const summary: AiPolicySummary = { allowed: [], denied: [], custom: [] };
  if (!policy || policy === 'allow-all') return summary;

  const map: Record<string, AiCrawlerRule> = typeof policy === 'string' ? presetPolicy(policy) : policy;
  for (const [key, rule] of Object.entries(map)) {
    const name = key.trim();
    if (!name) continue;
    const vendor = name === '*' ? [] : crawlersForVendor(name);
    const agents = vendor.length > 0 ? vendor.map((crawler) => crawler.agent) : [name];

    if (typeof rule === 'object') {
      for (const agent of agents) summary.custom.push({ agent, allow: rule.allow ?? [], disallow: rule.disallow ?? [] });
    } else if (rule === 'deny') {
      summary.denied.push(...agents);
    } else {
      summary.allowed.push(...agents);
    }
  }
  return summary;
}
