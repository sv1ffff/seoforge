import { describe, expect, it } from 'vitest';
import type { AuditIssue } from '../src/audit/types.js';
import { monitorReport, pageReport, renderMonitorHtml } from '../src/monitor.js';

const missingTitle: AuditIssue = {
  code: 'title-missing',
  category: 'content',
  severity: 'error',
  message: 'Page has no title.',
  fix: 'Add a unique title.',
  pages: [],
  count: 1,
};

const thinContent: AuditIssue = {
  code: 'thin-content',
  category: 'content',
  severity: 'warning',
  message: 'Page has very little text.',
  fix: 'Write at least a paragraph.',
  pages: [],
  count: 1,
};

describe('pageReport', () => {
  it('scores a page on its own', () => {
    const report = pageReport('/about', 'https://harborlane.example/about', [missingTitle], '2026-12-19T00:00:00.000Z');
    expect(report.path).toBe('/about');
    expect(report.checkedAt).toBe('2026-12-19T00:00:00.000Z');
    expect(report.score.total).toBeLessThan(100);
  });

  it('gives a clean page full marks', () => {
    expect(pageReport('/', 'https://harborlane.example/', []).score.total).toBe(100);
  });
});

describe('monitorReport', () => {
  const pages = [
    pageReport('/about', 'https://harborlane.example/about', [missingTitle, thinContent]),
    pageReport('/menu', 'https://harborlane.example/menu', [thinContent]),
    pageReport('/', 'https://harborlane.example/', []),
  ];
  const report = monitorReport(pages);

  it('counts pages, issues and severities', () => {
    expect(report.pageCount).toBe(3);
    expect(report.issueCount).toBe(3);
    expect(report.errors).toBe(1);
    expect(report.warnings).toBe(2);
  });

  it('groups the same rule across pages', () => {
    const thin = report.byRule.find((issue) => issue.code === 'thin-content');
    expect(thin?.pages).toEqual(['/about', '/menu']);
    expect(thin?.count).toBe(2);
    expect(report.byRule).toHaveLength(2);
  });

  it('does not mutate the page issues while grouping', () => {
    expect(pages[0]?.issues[1]?.pages).toEqual([]);
  });

  it('scores the site as a whole', () => {
    expect(report.score.total).toBeLessThan(100);
    expect(report.score.total).toBeGreaterThan(0);
  });

  it('handles having seen nothing yet', () => {
    const empty = monitorReport([]);
    expect(empty.pageCount).toBe(0);
    expect(empty.issueCount).toBe(0);
    expect(empty.score.total).toBe(100);
  });
});

describe('renderMonitorHtml', () => {
  const html = renderMonitorHtml(
    monitorReport([
      pageReport('/about', 'https://harborlane.example/about', [missingTitle]),
      pageReport('/<script>', 'https://harborlane.example/x', []),
    ]),
  );

  it('lists each page with its score', () => {
    expect(html).toContain('href="/about"');
    expect(html).toContain('grade');
  });

  it('shows the rule and its fix', () => {
    expect(html).toContain('title-missing');
    expect(html).toContain('Add a unique title.');
  });

  it('escapes page paths', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('says so when nothing has been checked', () => {
    const empty = renderMonitorHtml(monitorReport([]));
    expect(empty).toContain('No pages checked yet.');
    expect(empty).toContain('Nothing to fix.');
  });

  it('uses the singular for one page and one issue', () => {
    const one = renderMonitorHtml(monitorReport([pageReport('/a', 'https://x.example/a', [thinContent])]));
    expect(one).toContain('1 page checked, 1 issue');
  });
});
