import type { AuditIssue, AuditScore } from './audit/types.js';
import { scoreAudit } from './audit/score.js';

export interface DevPageReport {
  /** The path as the dev server saw it, such as `/about`. */
  path: string;
  url: string;
  issues: AuditIssue[];
  score: AuditScore;
  checkedAt: string;
}

export interface DevMonitorReport {
  pages: DevPageReport[];
  pageCount: number;
  issueCount: number;
  errors: number;
  warnings: number;
  /** One entry per rule, with every page it showed up on. */
  byRule: AuditIssue[];
  score: AuditScore;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** The result for one page as the dev server saw it. */
export function pageReport(path: string, url: string, issues: AuditIssue[], checkedAt = new Date().toISOString()): DevPageReport {
  return { path, url, issues, score: scoreAudit(issues, 1), checkedAt };
}

/** Rolls every page seen so far into one report for the endpoint. */
export function monitorReport(pages: DevPageReport[]): DevMonitorReport {
  const byCode = new Map<string, AuditIssue>();
  let errors = 0;
  let warnings = 0;
  let issueCount = 0;

  for (const page of pages) {
    for (const issue of page.issues) {
      issueCount += 1;
      if (issue.severity === 'error') errors += 1;
      if (issue.severity === 'warning') warnings += 1;
      const existing = byCode.get(issue.code);
      if (existing) {
        existing.pages.push(page.path);
        existing.count = existing.pages.length;
      } else {
        byCode.set(issue.code, { ...issue, pages: [page.path], count: 1 });
      }
    }
  }

  const all = pages.flatMap((page) => page.issues);
  return {
    pages,
    pageCount: pages.length,
    issueCount,
    errors,
    warnings,
    byRule: [...byCode.values()],
    score: scoreAudit(all, Math.max(1, pages.length)),
  };
}

/** A small dashboard at `/__seoforge/ui`, styled inline so it needs nothing. */
export function renderMonitorHtml(report: DevMonitorReport): string {
  const rows = report.pages
    .map((page) => {
      const codes = page.issues.length > 0 ? page.issues.map((issue) => `<code>${escapeHtml(issue.code)}</code>`).join(' ') : '<span class="ok">clean</span>';
      return `<tr><td><a href="${escapeHtml(page.path)}">${escapeHtml(page.path)}</a></td><td>${page.score.total}</td><td>${page.score.grade}</td><td>${codes}</td></tr>`;
    })
    .join('\n');

  const rules = report.byRule
    .map(
      (issue) =>
        `<li class="${issue.severity}"><code>${escapeHtml(issue.code)}</code> ${escapeHtml(issue.message)}<br><small>${escapeHtml(issue.fix)}</small><br><small class="pages">${escapeHtml(issue.pages.join(', '))}</small></li>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>seoforge dev monitor</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 32px; background: #0d1117; color: #e6edf3; font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p.lead { margin: 0 0 24px; color: #8b949e; }
  .score { font-size: 40px; font-weight: 700; }
  .grade { color: #8b949e; margin-left: 8px; font-size: 18px; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0 32px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #21262d; vertical-align: top; }
  th { color: #8b949e; font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; }
  code { background: #161b22; border: 1px solid #21262d; border-radius: 4px; padding: 1px 5px; font-size: 12.5px; }
  a { color: #58a6ff; }
  ul { list-style: none; padding: 0; }
  li { border-left: 3px solid #30363d; padding: 8px 12px; margin: 0 0 8px; background: #11161d; }
  li.error { border-left-color: #f85149; }
  li.warning { border-left-color: #d29922; }
  small { color: #8b949e; }
  .ok { color: #3fb950; }
  .empty { color: #3fb950; }
</style>
</head>
<body>
<h1>seoforge dev monitor</h1>
<p class="lead">${plural(report.pageCount, 'page')} checked, ${plural(report.issueCount, 'issue')} (${plural(report.errors, 'error')}, ${plural(report.warnings, 'warning')}). Reload a page to check it again.</p>
<p><span class="score">${report.score.total}</span><span class="grade">grade ${report.score.grade}</span></p>
<h2>Pages</h2>
<table>
<thead><tr><th>Path</th><th>Score</th><th>Grade</th><th>Issues</th></tr></thead>
<tbody>
${rows || '<tr><td colspan="4" class="empty">No pages checked yet.</td></tr>'}
</tbody>
</table>
<h2>Rules</h2>
${rules ? `<ul>\n${rules}\n</ul>` : '<p class="empty">Nothing to fix.</p>'}
</body>
</html>
`;
}
