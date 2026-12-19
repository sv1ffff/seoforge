import { describe, expect, it } from 'vitest';
import {
  aiCrawlerGroups,
  aiCrawlerVendors,
  aiPolicySummary,
  buildSeo,
  crawlersByPurpose,
  crawlersForVendor,
  isAiCrawler,
} from '../src/index.js';
import { site } from './fixtures.js';

const agentsOf = (groups: { userAgent: string | string[] }[]) =>
  groups.flatMap((group) => (Array.isArray(group.userAgent) ? group.userAgent : [group.userAgent]));

describe('per-crawler policy', () => {
  it('blocks one crawler and leaves the rest alone', () => {
    const { groups, unknownAgents } = aiCrawlerGroups({ GPTBot: 'deny' });
    expect(agentsOf(groups)).toEqual(['GPTBot']);
    expect(groups[0]?.disallow).toEqual(['/']);
    expect(unknownAgents).toEqual([]);
  });

  it('expands a vendor name to every crawler that vendor runs', () => {
    const { groups } = aiCrawlerGroups({ OpenAI: 'deny' });
    expect(agentsOf(groups)).toEqual(['GPTBot', 'OAI-SearchBot', 'ChatGPT-User']);
  });

  it('mixes allowed and blocked crawlers from different vendors', () => {
    const { groups } = aiCrawlerGroups({ Anthropic: 'deny', PerplexityBot: 'allow' });
    expect(groups).toEqual([
      { userAgent: ['ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'anthropic-ai'], disallow: ['/'] },
      { userAgent: ['PerplexityBot'], allow: ['/'] },
    ]);
  });

  it('gives a crawler its own path rules', () => {
    const { groups } = aiCrawlerGroups({ GPTBot: { allow: ['/blog'], disallow: ['/admin'], crawlDelay: 10 } });
    expect(groups).toEqual([{ userAgent: ['GPTBot'], allow: ['/blog'], disallow: ['/admin'], crawlDelay: 10 }]);
  });

  it('leaves out the parts of a rule that were not given', () => {
    const { groups } = aiCrawlerGroups({ GPTBot: { disallow: ['/private'] } });
    expect(groups).toEqual([{ userAgent: ['GPTBot'], disallow: ['/private'] }]);
  });

  it('accepts a path rule for a whole vendor', () => {
    const { groups } = aiCrawlerGroups({ Google: { allow: ['/'], crawlDelay: 5 } });
    expect(groups[0]?.userAgent).toEqual(['Google-Extended']);
  });

  it('reports a name it does not know and still writes the rule', () => {
    const { groups, unknownAgents } = aiCrawlerGroups({ MysteryBot: 'deny' });
    expect(unknownAgents).toEqual(['MysteryBot']);
    expect(agentsOf(groups)).toEqual(['MysteryBot']);
  });

  it('skips blank keys and keeps the wildcard', () => {
    const { groups } = aiCrawlerGroups({ '  ': 'deny', '*': 'allow' });
    expect(groups).toEqual([{ userAgent: ['*'], allow: ['/'] }]);
  });

  it('writes nothing for allow-all and for no policy', () => {
    expect(aiCrawlerGroups(undefined)).toEqual({ groups: [], unknownAgents: [] });
    expect(aiCrawlerGroups('allow-all')).toEqual({ groups: [], unknownAgents: [] });
  });

  it('keeps the presets working', () => {
    const groups = aiCrawlerGroups('deny-training').groups;
    const blocked = agentsOf(groups.filter((group) => group.disallow?.includes('/')));
    const open = agentsOf(groups.filter((group) => group.allow?.includes('/')));
    expect(blocked).toContain('GPTBot');
    expect(blocked).not.toContain('ChatGPT-User');
    expect(open).toContain('ChatGPT-User');
    expect(agentsOf(aiCrawlerGroups('deny-all').groups)).toContain('Perplexity-User');
  });

  it('lists vendors, purposes and the crawlers of one vendor', () => {
    expect(aiCrawlerVendors()).toContain('OpenAI');
    expect(crawlersForVendor('openai')).toHaveLength(3);
    expect(crawlersForVendor('nobody')).toEqual([]);
    expect(crawlersByPurpose('user')).toContain('Perplexity-User');
    expect(isAiCrawler(' gptbot ')).toBe(true);
    expect(isAiCrawler('NotABot')).toBe(false);
  });
});

describe('aiPolicySummary', () => {
  it('sorts the policy into allowed, blocked and custom', () => {
    const summary = aiPolicySummary({ OpenAI: 'deny', PerplexityBot: 'allow', GPTBot: { allow: ['/blog'] } });
    expect(summary.denied).toEqual(['GPTBot', 'OAI-SearchBot', 'ChatGPT-User']);
    expect(summary.allowed).toEqual(['PerplexityBot']);
    expect(summary.custom).toEqual([{ agent: 'GPTBot', allow: ['/blog'], disallow: [] }]);
  });

  it('is empty for allow-all and for no policy', () => {
    expect(aiPolicySummary(undefined)).toEqual({ allowed: [], denied: [], custom: [] });
    expect(aiPolicySummary('allow-all')).toEqual({ allowed: [], denied: [], custom: [] });
  });

  it('skips a blank key', () => {
    expect(aiPolicySummary({ ' ': 'deny' }).denied).toEqual([]);
  });

  it('keeps the wildcard and a name it does not know as written', () => {
    expect(aiPolicySummary({ '*': 'deny' }).denied).toEqual(['*']);
    expect(aiPolicySummary({ MysteryBot: 'deny' }).denied).toEqual(['MysteryBot']);
    expect(aiPolicySummary('deny-all').denied).toContain('GPTBot');
  });
});

describe('llms.txt crawler policy section', () => {
  it('is left out unless asked for', () => {
    const artifacts = buildSeo({ site, robots: { ai: 'deny-training' }, llms: { summary: 'Coffee.' } });
    expect(artifacts.llmsTxt).not.toContain('Crawler policy');
  });

  it('lists what the robots file does', () => {
    const artifacts = buildSeo({
      site,
      robots: { ai: { OpenAI: 'deny', PerplexityBot: 'allow', GPTBot: { allow: ['/blog'], disallow: ['/admin'] } } },
      llms: { summary: 'Coffee.', crawlerPolicy: true },
    });
    expect(artifacts.llmsTxt).toContain('## Crawler policy');
    expect(artifacts.llmsTxt).toContain('- Allowed: PerplexityBot');
    expect(artifacts.llmsTxt).toContain('- Blocked: GPTBot, OAI-SearchBot, ChatGPT-User');
    expect(artifacts.llmsTxt).toContain('- GPTBot: allow /blog; disallow /admin');
    expect(artifacts.llmsFullTxt).toContain('## Crawler policy');
    expect(artifacts.robots).toContain('User-agent: PerplexityBot');
  });

  it('describes a crawler with no path rules', () => {
    const artifacts = buildSeo({ site, robots: { ai: { GPTBot: {} } }, llms: { crawlerPolicy: true } });
    expect(artifacts.llmsTxt).toContain('- GPTBot: no path rules');
  });

  it('writes nothing extra when the policy is allow-all', () => {
    const artifacts = buildSeo({ site, robots: { ai: 'allow-all' }, llms: { crawlerPolicy: true } });
    expect(artifacts.llmsTxt).toContain('## Crawler policy');
    expect(artifacts.llmsTxt).not.toContain('- Allowed:');
  });
});
