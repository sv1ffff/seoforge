import { describe, expect, it } from 'vitest';
import { extractEntities, faqFromHtml, faqNode, findProfiles, suggestInternalLinks, weakestPages } from '../src/index.js';
import type { AuditIssue, AuditReport, PageAudit } from '../src/audit/types.js';

function page(url: string, overrides: Partial<PageAudit> = {}): PageAudit {
  return {
    url,
    finalUrl: url,
    status: 200,
    depth: 0,
    contentType: 'text/html',
    redirects: 0,
    wordCount: 400,
    alternates: {},
    h1: [],
    headings: [],
    hasMain: true,
    emptyLinks: 0,
    unlabelledInputs: 0,
    keywords: [],
    linkedUrls: [],
    images: { total: 0, missingAlt: 0 },
    links: { internal: 0, external: 0 },
    jsonLdTypes: [],
    jsonLdBlocks: [],
    noindex: false,
    issues: [],
    ...overrides,
  };
}

const report = (pages: PageAudit[]): AuditReport => ({
  site: { url: 'https://shop.example', origin: 'https://shop.example', host: 'shop.example', https: true },
  startedAt: '2026-12-19T10:00:00.000Z',
  stats: { crawled: pages.length, ok: pages.length, redirects: 0, errors: 0, blockedByRobots: 0, totalWords: 1000, durationMs: 800 },
  pages,
  siteIssues: [],
  issues: [],
  score: {
    total: 80,
    grade: 'B',
    categories: { crawlability: 18, indexability: 22, 'structured-data': 12, content: 15, social: 9, 'answer-readiness': 8 },
    deductions: { crawlability: 2, indexability: 3, 'structured-data': 3, content: 5, social: 1, 'answer-readiness': 2 },
  },
});

describe('suggestInternalLinks', () => {
  const pages = [
    page('https://shop.example/pricing', { title: 'Pricing', keywords: ['rate', 'weekly', 'booked', 'studio'], linkedUrls: ['https://shop.example/'] }),
    page('https://shop.example/plans', { title: 'Plans', keywords: ['rate', 'weekly', 'booked'] }),
    page('https://shop.example/about', { title: 'About', keywords: ['studio', 'lisbon'] }),
    page('https://shop.example/blog', { title: 'Blog', keywords: ['coffee', 'roast'] }),
  ];

  it('suggests pages that share words and are not linked yet', () => {
    const suggestions = suggestInternalLinks(report(pages), { limit: 1 });
    const fromPricing = suggestions.filter((entry) => entry.from.endsWith('/pricing'));
    expect(fromPricing).toHaveLength(1);
    expect(fromPricing[0]?.to).toBe('https://shop.example/plans');
    expect(fromPricing[0]?.anchor).toBe('Plans');
    expect(fromPricing[0]?.shared).toEqual(['rate', 'weekly', 'booked']);
  });

  it('does not suggest a page that is already linked', () => {
    const linked = page('https://shop.example/pricing', {
      title: 'Pricing',
      keywords: ['rate', 'weekly', 'booked', 'studio'],
      linkedUrls: ['https://shop.example/', 'https://shop.example/plans'],
    });
    const target = page('https://shop.example/plans', { title: 'Plans', keywords: ['rate', 'weekly', 'booked'] });
    const suggestions = suggestInternalLinks(report([linked, target]));
    expect(suggestions.filter((entry) => entry.from === linked.url && entry.to.endsWith('/plans'))).toHaveLength(0);
  });

  it('skips a weak match and an error page', () => {
    const suggestions = suggestInternalLinks(report([pages[0]!, pages[3]!, page('https://shop.example/gone', { status: 404 })]), { minScore: 1 });
    expect(suggestions.every((entry) => entry.to !== 'https://shop.example/gone')).toBe(true);
  });

  it('suggests nothing to or from a noindex page', () => {
    const hidden = page('https://shop.example/orders', { title: 'Your orders', keywords: ['rate', 'weekly', 'booked'], noindex: true });
    const suggestions = suggestInternalLinks(report([pages[0]!, pages[1]!, hidden]), { minScore: 1 });
    expect(suggestions.some((entry) => entry.to === hidden.url)).toBe(false);
    expect(suggestions.some((entry) => entry.from === hidden.url)).toBe(false);
  });

  it('still suggests between the indexable pages around it', () => {
    const hidden = page('https://shop.example/orders', { title: 'Your orders', keywords: ['rate', 'weekly', 'booked'], noindex: true });
    const suggestions = suggestInternalLinks(report([pages[0]!, pages[1]!, hidden]), { minScore: 1 });
    expect(suggestions.some((entry) => entry.from.endsWith('/pricing') && entry.to.endsWith('/plans'))).toBe(true);
  });

  it('falls back to the first heading for the anchor text', () => {
    const target = page('https://shop.example/rates', { keywords: ['rate', 'weekly', 'booked'], h1: ['Our rates'] });
    const suggestions = suggestInternalLinks(report([pages[0]!, target]), { limit: 1 });
    expect(suggestions.find((entry) => entry.from === pages[0]!.url)?.anchor).toBe('Our rates');
  });
});

describe('extractEntities', () => {
  it('finds names that show up on more than one page', () => {
    const entities = extractEntities(
      report([
        page('https://shop.example/a', { title: 'Fieldnote Studio prices', headings: [{ level: 2, text: 'Why Fieldnote Studio' }] }),
        page('https://shop.example/b', { title: 'Fieldnote Studio about', headings: [{ level: 2, text: 'Lisbon' }] }),
        page('https://shop.example/c', { title: 'Lisbon notes' }),
      ]),
    );
    const studio = entities.find((entity) => entity.name === 'Fieldnote Studio');
    expect(studio?.pages).toBe(2);
    expect(entities.map((entity) => entity.name)).toContain('Lisbon');
  });

  it('ignores a name that appears once and very short words', () => {
    const entities = extractEntities(report([page('https://shop.example/a', { title: 'Solo Mention' }), page('https://shop.example/b', { title: 'Other' })]));
    expect(entities.map((entity) => entity.name)).not.toContain('Solo Mention');
    expect(entities.every((entity) => entity.name.length >= 3)).toBe(true);
  });
});

describe('findProfiles', () => {
  it('reads the profiles a page links to, in order and without repeats', () => {
    const html = `
      <a href="https://github.com/fieldnote">GitHub</a>
      <a href="https://www.linkedin.com/company/fieldnote">LinkedIn</a>
      <a href="https://x.com/fieldnote">X</a>
      <a href="https://github.com/fieldnote">GitHub again</a>
      <a href="https://example.com/elsewhere">Elsewhere</a>`;
    expect(findProfiles(html)).toEqual([
      { url: 'https://github.com/fieldnote', label: 'GitHub' },
      { url: 'https://www.linkedin.com/company/fieldnote', label: 'LinkedIn' },
      { url: 'https://x.com/fieldnote', label: 'X' },
    ]);
  });

  it('ignores a link that is not a url', () => {
    expect(findProfiles('<a href="/local">Local</a>')).toEqual([]);
  });
});

describe('faqFromHtml', () => {
  const html = `
    <h2>What is the weekly rate?</h2><p>One rate for the two of us, booked a month ahead.</p>
    <h2>Do you travel?</h2><p>Inside Portugal it is included, elsewhere we bill at cost.</p>
    <h2>Our process</h2><p>Research, sketches, then the build. This one is not a question.</p>
    <h3>Where are you based?</h3><p>Lisbon.</p>`;

  it('turns question headings and the paragraph under them into items', () => {
    const items = faqFromHtml(html);
    expect(items.map((item) => item.question)).toEqual(['What is the weekly rate?', 'Do you travel?']);
    expect(items[0]?.answer).toBe('One rate for the two of us, booked a month ahead.');
  });

  it('builds a FAQPage node', () => {
    const node = faqNode(faqFromHtml(html), { url: 'https://shop.example/faq', id: 'https://shop.example/faq#faq' });
    expect(node['@type']).toBe('FAQPage');
    expect(node['@id']).toBe('https://shop.example/faq#faq');
    expect((node.mainEntity as unknown[]).length).toBe(2);
  });

  it('drops an answer that is too short to be useful', () => {
    const short = '<h2>Why us?</h2><p>Because.</p>';
    expect(faqFromHtml(short)).toEqual([]);
  });

  it('copes with a heading that has no paragraph', () => {
    expect(faqFromHtml('<h2>Why us?</h2><h2>Next</h2><p>Something long enough to count as an answer.</p>')).toEqual([]);
  });
});

describe('weakestPages', () => {
  it('sorts by the number of findings', () => {
    const issue: AuditIssue = { code: 'X', category: 'content', severity: 'info', message: 'x', fix: 'y', pages: [], count: 0 };
    const worst = weakestPages(report([page('https://shop.example/a'), page('https://shop.example/b', { issues: [issue, issue] }), page('https://shop.example/c', { status: 500 })]));
    expect(worst.map((entry) => entry.url)).toEqual(['https://shop.example/b', 'https://shop.example/a']);
  });
});

describe('edges the crawler runs into', () => {
  const issue: AuditIssue = { code: 'X', category: 'content', severity: 'info', message: 'x', fix: 'y', pages: [], count: 0 };

  it('suggests without a title or a heading, falling back to the url', () => {
    const from = page('https://shop.example/a', { keywords: ['rate', 'weekly'] });
    const target = page('https://shop.example/b', { keywords: ['rate', 'weekly'] });
    const suggestions = suggestInternalLinks(report([from, target]), { limit: 1 });
    expect(suggestions[0]?.anchor).toBe('https://shop.example/b');
  });

  it('breaks a tie by url so the order is stable', () => {
    const from = page('https://shop.example/a', { keywords: ['rate', 'weekly'] });
    const first = page('https://shop.example/b', { keywords: ['rate', 'weekly'] });
    const second = page('https://shop.example/c', { keywords: ['rate', 'weekly'] });
    const suggestions = suggestInternalLinks(report([from, second, first]), { limit: 2 }).filter((entry) => entry.from === from.url);
    expect(suggestions.map((entry) => entry.to)).toEqual(['https://shop.example/b', 'https://shop.example/c']);
  });

  it('matches a linked page written without a scheme', () => {
    const from = page('https://shop.example/a', { keywords: ['rate', 'weekly'], linkedUrls: ['not a url'] });
    const target = page('https://shop.example/b', { keywords: ['rate', 'weekly'] });
    const suggestions = suggestInternalLinks(report([from, target]), { limit: 1 });
    expect(suggestions[0]?.to).toBe('https://shop.example/b');
  });

  it('skips a name too short to be an entity and a page with no title', () => {
    const entities = extractEntities(
      report([
        page('https://shop.example/a', { headings: [{ level: 2, text: 'AI and everything' }] }),
        page('https://shop.example/b', { headings: [{ level: 2, text: 'AI again' }] }),
      ]),
    );
    expect(entities.map((entity) => entity.name)).not.toContain('AI');
  });

  it('ignores a profile link that does not parse', () => {
    expect(findProfiles('<a href="http://[bad">broken</a>')).toEqual([]);
  });

  it('breaks a tie in the weakest pages list by url', () => {
    const worst = weakestPages(report([page('https://shop.example/b', { issues: [issue] }), page('https://shop.example/a', { issues: [issue] })]));
    expect(worst.map((entry) => entry.url)).toEqual(['https://shop.example/a', 'https://shop.example/b']);
  });

  it('builds a faq node with no options', () => {
    const node = faqNode([]);
    expect(node['@type']).toBe('FAQPage');
    expect(node.url).toBeUndefined();
    expect(node['@id']).toBeUndefined();
  });
});
