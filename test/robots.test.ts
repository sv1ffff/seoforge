import { describe, expect, it } from 'vitest';
import { buildRobots, buildRobotsWithMeta } from '../src/robots.js';
import { AI_CRAWLER_NAMES, aiCrawlerGroups, isAiCrawler } from '../src/ai-crawlers.js';

describe('buildRobots', () => {
  it('matches the expected document', () => {
    expect(
      buildRobots({
        siteUrl: 'https://harborlane.example',
        ai: 'deny-training',
        rules: [{ userAgent: '*', allow: ['/'], disallow: ['/admin', '/cart'] }],
        sitemaps: ['https://harborlane.example/sitemap.xml'],
      }),
    ).toMatchSnapshot();
  });

  it('defaults to allowing everything and nothing else', () => {
    expect(buildRobots({ comments: false })).toBe('User-agent: *\nAllow: /\n');
  });

  it('adds a Host line only when asked', () => {
    expect(buildRobots({ comments: false, host: 'harborlane.example' })).toContain('Host: harborlane.example');
    expect(buildRobots({ comments: false })).not.toContain('Host:');
  });

  it('prefixes relative paths so they are not silently ignored', () => {
    const text = buildRobots({ comments: false, rules: [{ userAgent: '*', disallow: ['admin'] }] });
    expect(text).toContain('Disallow: /admin');
  });

  it('emits an empty Disallow when a group allows everything', () => {
    const text = buildRobots({ comments: false, rules: [{ userAgent: 'GPTBot' }] });
    expect(text).toBe('User-agent: GPTBot\nDisallow:\n');
  });

  it('groups crawlers that share a rule set', () => {
    const { groups } = aiCrawlerGroups('deny-all');
    expect(groups).toHaveLength(1);
    expect(groups[0]?.userAgent).toHaveLength(AI_CRAWLER_NAMES.length);
  });

  it('keeps search and user-triggered fetchers open under deny-training', () => {
    const { groups } = aiCrawlerGroups('deny-training');
    const denied = (groups.find((group) => group.disallow)?.userAgent ?? []) as string[];
    expect(denied).toContain('GPTBot');
    expect(denied).toContain('CCBot');
    expect(denied).not.toContain('ChatGPT-User');
    expect(denied).not.toContain('OAI-SearchBot');
    expect(denied).not.toContain('Perplexity-User');
  });

  it('takes an explicit per-crawler map and reports unknown names', () => {
    const { groups, unknownAgents } = aiCrawlerGroups({ GPTBot: 'deny', PerplexityBot: 'allow', NotARealBot: 'deny' });
    expect(groups).toEqual([
      { userAgent: ['GPTBot', 'NotARealBot'], disallow: ['/'] },
      { userAgent: ['PerplexityBot'], allow: ['/'] },
    ]);
    expect(unknownAgents).toEqual(['NotARealBot']);
  });

  it('writes no AI groups for allow-all', () => {
    expect(aiCrawlerGroups('allow-all').groups).toEqual([]);
    expect(buildRobots({ comments: false, ai: 'allow-all' })).toBe('User-agent: *\nAllow: /\n');
  });

  it('recognizes crawler names case-insensitively', () => {
    expect(isAiCrawler('gptbot')).toBe(true);
    expect(isAiCrawler('Googlebot')).toBe(false);
  });

  it('reports the unknown names it was given', () => {
    const result = buildRobotsWithMeta({ ai: { MysteryBot: 'deny' } });
    expect(result.unknownAgents).toEqual(['MysteryBot']);
    expect(result.text).toContain('User-agent: MysteryBot');
  });
});
