import { describe, expect, it } from 'vitest';
import { compareAudits, formatComparison, scoreBadge } from '../src/index.js';
import type { AuditIssue, AuditReport } from '../src/audit/types.js';

const issue = (code: string, severity: AuditIssue['severity'] = 'warning', pages = 1): AuditIssue => ({
  code,
  category: 'content',
  severity,
  message: code,
  fix: 'Fix it.',
  pages: Array.from({ length: pages }, (_, index) => `https://shop.example/${index}`),
  count: pages,
});

const report = (total: number, issues: AuditIssue[], categories: Partial<Record<keyof AuditReport['score']['categories'], number>> = {}): AuditReport => ({
  site: { url: 'https://shop.example', origin: 'https://shop.example', host: 'shop.example', https: true },
  startedAt: '2026-12-19T10:00:00.000Z',
  stats: { crawled: 2, ok: 2, redirects: 0, errors: 0, blockedByRobots: 0, totalWords: 400, durationMs: 900 },
  pages: [],
  siteIssues: [],
  issues,
  score: {
    total,
    grade: total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : total >= 60 ? 'D' : 'F',
    categories: {
      crawlability: 18,
      indexability: 22,
      'structured-data': 12,
      content: 15,
      social: 9,
      'answer-readiness': 8,
      ...categories,
    },
    deductions: { crawlability: 2, indexability: 3, 'structured-data': 3, content: 5, social: 1, 'answer-readiness': 2 },
  },
});

describe('compareAudits', () => {
  it('reports a score drop as a regression', () => {
    const comparison = compareAudits(report(82, [issue('A'), issue('B')]), report(74, [issue('A'), issue('B')]));
    expect(comparison.score).toEqual({ before: 82, after: 74, delta: -8 });
    expect(comparison.regressed).toBe(true);
    expect(formatComparison(comparison)).toContain('82 -> 74 (-8)');
    expect(formatComparison(comparison)).toContain('Regression: yes');
  });

  it('treats a rise with nothing new as no regression', () => {
    const comparison = compareAudits(report(70, [issue('A'), issue('B')]), report(88, [issue('A')]));
    expect(comparison.regressed).toBe(false);
    expect(comparison.fixed.map((entry) => entry.code)).toEqual(['B']);
    expect(formatComparison(comparison)).toContain('Fixed: B');
    expect(formatComparison(comparison)).toContain('+18');
  });

  it('treats a new error as a regression even when the score holds', () => {
    const comparison = compareAudits(report(80, [issue('A')]), report(80, [issue('A'), issue('NEW', 'error')]));
    expect(comparison.regressed).toBe(true);
    expect(comparison.introduced.map((entry) => entry.code)).toEqual(['NEW']);
    expect(formatComparison(comparison)).toContain('New: NEW');
  });

  it('does not treat a new info line as a regression', () => {
    const comparison = compareAudits(report(80, []), report(80, [issue('HINT', 'info')]));
    expect(comparison.regressed).toBe(false);
  });

  it('spots a finding that got worse without changing its code', () => {
    const comparison = compareAudits(report(80, [issue('THIN_CONTENT', 'warning', 1)]), report(76, [issue('THIN_CONTENT', 'error', 4)]));
    expect(comparison.worsened.map((entry) => entry.code)).toEqual(['THIN_CONTENT']);
    expect(formatComparison(comparison)).toContain('Worse: THIN_CONTENT');
  });

  it('reports the category deltas', () => {
    const comparison = compareAudits(report(80, []), report(70, [], { content: 5 }));
    expect(comparison.categories.content).toEqual({ before: 15, after: 5, delta: -10 });
    expect(comparison.categories.crawlability.delta).toBe(0);
  });

  it('keeps the site and the time of both runs', () => {
    const comparison = compareAudits(report(80, []), report(81, []));
    expect(comparison.before.url).toBe('https://shop.example');
    expect(comparison.after.startedAt).toBe('2026-12-19T10:00:00.000Z');
  });
});

describe('scoreBadge', () => {
  it('writes an svg with the score and the grade', () => {
    const svg = scoreBadge(report(82, []));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('82/100 B');
    expect(svg).toContain('aria-label="seo: 82/100 B"');
    expect(svg).toContain('#4a7d1f');
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('takes a label, a value and a colour', () => {
    const svg = scoreBadge(report(40, []), { label: 'geo', value: 'needs work', color: '#123456' });
    expect(svg).toContain('geo');
    expect(svg).toContain('needs work');
    expect(svg).toContain('#123456');
  });

  it('colours a failing score red and a passing one green', () => {
    expect(scoreBadge(report(30, []))).toContain('#a12222');
    expect(scoreBadge(report(95, []))).toContain('#1f7a3d');
  });
});
