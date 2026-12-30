import type { AuditCategory, AuditIssue, AuditReport } from './types.js';
import { AUDIT_CATEGORIES, CATEGORY_MAX } from './types.js';

const CATEGORY_LABEL: Record<AuditCategory, string> = {
  crawlability: 'Crawlability',
  indexability: 'Indexability',
  'structured-data': 'Structured data',
  content: 'Content',
  social: 'Social',
  'answer-readiness': 'Answer readiness',
};

function bar(value: number, max: number, width = 10): string {
  const filled = Math.round((value / max) * width);
  return `${'#'.repeat(filled)}${'-'.repeat(width - filled)}`;
}

function pageList(issue: AuditIssue, limit = 3): string {
  if (issue.pages.length === 0) return '';
  const shown = issue.pages.slice(0, limit).join(', ');
  const rest = issue.pages.length - Math.min(limit, issue.pages.length);
  return rest > 0 ? `${shown} and ${rest} more` : shown;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** Renders the report for a terminal. */
export function formatAudit(report: AuditReport): string {
  const lines: string[] = [];
  const { site, stats, score } = report;

  lines.push(`SEO audit of ${site.url}`);
  lines.push(
    `Score ${score.total}/100 (${score.grade})  ${plural(stats.crawled, 'page')} in ${(stats.durationMs / 1000).toFixed(1)}s`,
  );
  lines.push('');

  for (const category of AUDIT_CATEGORIES) {
    const value = score.categories[category];
    const max = CATEGORY_MAX[category];
    const label = CATEGORY_LABEL[category].padEnd(16, ' ');
    lines.push(`${label} ${String(value).padStart(2, ' ')}/${max}  [${bar(value, max)}]`);
  }

  const notes = report.notes ?? [];
  if (notes.length > 0) {
    lines.push('');
    for (const note of notes) lines.push(`Note: ${note}`);
  }

  if (report.siteIssues.length > 0) {
    lines.push('', 'Site files');
    for (const issue of report.siteIssues) {
      lines.push(`  ${issue.severity.toUpperCase()} ${issue.code}: ${issue.message}`);
    }
  }

  lines.push('', 'Fixes, highest impact first');
  if (report.issues.length === 0) {
    lines.push('  nothing to fix');
  } else {
    report.issues.forEach((issue, index) => {
      const cost = score.deductions[issue.category];
      lines.push(
        `${index + 1}. [${issue.severity}] ${issue.code}: ${issue.message}  (${CATEGORY_LABEL[issue.category].toLowerCase()})`,
      );
      lines.push(`   fix: ${issue.fix}`);
      const pages = pageList(issue);
      if (pages) lines.push(`   pages: ${pages}`);
      if (index === 0 && cost > 0) lines.push(`   ${CATEGORY_LABEL[issue.category]} lost ${cost} points in total.`);
    });
  }

  lines.push('', 'Pages');
  const worst = [...report.pages]
    .sort((left, right) => right.issues.length - left.issues.length || left.url.localeCompare(right.url))
    .slice(0, 10);
  for (const page of worst) {
    lines.push(`  ${String(page.status).padEnd(3)} ${page.url}  (${plural(page.issues.length, 'issue')}, ${page.wordCount} words)`);
  }
  if (report.pages.length > worst.length) lines.push(`  and ${report.pages.length - worst.length} more pages`);

  const files: string[] = [];
  if (report.robots) files.push(`robots.txt ${report.robots.found ? 'ok' : 'missing'} (${report.robots.url})`);
  if (report.sitemap) {
    files.push(
      `sitemap ${report.sitemap.found ? `${report.sitemap.urlCount} URLs` : 'missing'} (${report.sitemap.url})`,
    );
  }
  if (report.llms) files.push(`llms.txt ${report.llms.found ? 'ok' : 'missing'} (${report.llms.url})`);
  if (files.length > 0) {
    lines.push('', 'Fetched');
    for (const file of files) lines.push(`  ${file}`);
  }

  return lines.join('\n');
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

/** Renders the same report as Markdown, for a pull request or a doc. */
export function auditToMarkdown(report: AuditReport): string {
  const { site, stats, score } = report;
  const lines: string[] = [];

  lines.push(`# SEO audit: ${site.host}`, '');
  lines.push(`**Score ${score.total}/100 (${score.grade})** across ${plural(stats.crawled, 'page')} in ${(stats.durationMs / 1000).toFixed(1)}s.`, '');
  for (const note of report.notes ?? []) lines.push(`> ${note}`, '');
  lines.push('| Area | Score |', '| --- | --- |');
  for (const category of AUDIT_CATEGORIES) {
    lines.push(`| ${CATEGORY_LABEL[category]} | ${score.categories[category]}/${CATEGORY_MAX[category]} |`);
  }

  lines.push('', '## Fixes', '');
  if (report.issues.length === 0) {
    lines.push('Nothing to fix.');
  } else {
    for (const issue of report.issues) {
      lines.push(`### ${issue.severity}: ${issue.message}`, '');
      lines.push(`- Code: \`${issue.code}\``);
      lines.push(`- Area: ${CATEGORY_LABEL[issue.category]}`);
      lines.push(`- Fix: ${issue.fix}`);
      if (issue.pages.length > 0) lines.push(`- Pages: ${issue.pages.length}`);
      lines.push('');
    }
  }

  lines.push('## Pages', '', '| Status | URL | Issues | Words |', '| --- | --- | --- | --- |');
  for (const page of report.pages) {
    lines.push(`| ${page.status} | ${escapeCell(page.url)} | ${page.issues.length} | ${page.wordCount} |`);
  }

  return `${lines.join('\n')}\n`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const GRADE_COLOR: Record<AuditReport['score']['grade'], string> = {
  A: '#1f7a3d',
  B: '#4a7d1f',
  C: '#9a6b00',
  D: '#a34b00',
  F: '#a12222',
};

/**
 * The report as one self-contained HTML file: no scripts, no external
 * stylesheets, so it opens from a build artifact or an email attachment.
 */
export function auditToHtml(report: AuditReport): string {
  const { site, stats, score, pages } = report;
  const when = new Date(report.startedAt).toISOString().replace('T', ' ').slice(0, 16);
  const band = score.grade;

  const categories = AUDIT_CATEGORIES.map((category) => {
    const value = score.categories[category];
    const max = CATEGORY_MAX[category];
    const percent = Math.round((value / max) * 100);
    return `<tr>
      <th scope="row">${escapeHtml(CATEGORY_LABEL[category])}</th>
      <td class="bar"><span style="width:${percent}%"></span></td>
      <td class="num">${value}/${max}</td>
    </tr>`;
  }).join('\n');

  const issues = report.issues
    .map(
      (issue) => `<tr class="sev-${issue.severity}">
      <td><span class="tag">${escapeHtml(issue.severity)}</span></td>
      <td><code>${escapeHtml(issue.code)}</code><div class="msg">${escapeHtml(issue.message)}</div><div class="fix">${escapeHtml(issue.fix)}</div>${
        issue.pages.length > 0 ? `<div class="pages">${escapeHtml(pageList(issue, 5))}</div>` : ''
      }</td>
      <td class="num">${issue.count || issue.pages.length || 1}</td>
    </tr>`,
    )
    .join('\n');

  const pageRows = pages
    .map(
      (page) => `<tr>
      <td class="num">${page.status}</td>
      <td class="url">${escapeHtml(page.url)}</td>
      <td class="num">${page.wordCount}</td>
      <td class="num">${page.issues.length}</td>
    </tr>`,
    )
    .join('\n');

  const notesHtml = (report.notes ?? []).map((note) => `<p class="note">${escapeHtml(note)}</p>`).join('\n  ');

  const files = [
    report.robots ? `robots.txt: ${report.robots.found ? `${report.robots.sitemaps.length} sitemap(s), ${report.robots.namedAgents.length} named agent(s)` : 'missing'}` : '',
    report.sitemap ? `sitemap: ${report.sitemap.found ? `${report.sitemap.urlCount} URL(s)${report.sitemap.isIndex ? ` from ${report.sitemap.children} child file(s)` : ''}` : 'missing'}` : '',
    report.llms ? `llms.txt: ${report.llms.found ? `${report.llms.links} link(s)` : 'missing'}` : '',
  ].filter(Boolean);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEO audit of ${escapeHtml(site.host)}</title>
<style>
  :root { color-scheme: light; --ink: #16181d; --muted: #5c6270; --line: #e3e6ec; --bg: #fbfbfc; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 2.5rem 1.5rem 4rem; background: var(--bg); color: var(--ink);
         font: 16px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  main { max-width: 60rem; margin: 0 auto; }
  h1 { font-size: 1.5rem; margin: 0 0 .25rem; }
  h1 a { color: inherit; text-decoration: none; border-bottom: 1px solid var(--line); }
  h2 { font-size: 1rem; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 2.5rem 0 .75rem; }
  .meta { color: var(--muted); font-size: .9rem; }
  .note { color: var(--muted); font-size: .9rem; margin: .5rem 0 0; }
  .score { display: flex; align-items: baseline; gap: .75rem; margin: 1.25rem 0 .25rem; }
  .score .total { font-size: 3rem; font-weight: 700; line-height: 1; }
  .score .grade { font-size: 1rem; font-weight: 700; color: #fff; background: ${GRADE_COLOR[band]}; padding: .15rem .5rem; border-radius: .35rem; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid var(--line); border-radius: .5rem; overflow: hidden; }
  th, td { text-align: left; padding: .55rem .75rem; border-bottom: 1px solid var(--line); vertical-align: top; font-size: .92rem; }
  tr:last-child td, tr:last-child th { border-bottom: 0; }
  th[scope="row"] { font-weight: 500; width: 11rem; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  td.bar { width: 40%; }
  td.bar span { display: block; height: .6rem; border-radius: .3rem; background: ${GRADE_COLOR[band]}; min-width: .2rem; }
  td.url { word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .85rem; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .85rem; }
  .msg { margin-top: .2rem; }
  .fix { color: var(--muted); margin-top: .15rem; }
  .pages { color: var(--muted); font-size: .8rem; margin-top: .25rem; word-break: break-all; }
  .tag { font-size: .7rem; text-transform: uppercase; letter-spacing: .06em; padding: .1rem .4rem; border-radius: .25rem; border: 1px solid var(--line); }
  .sev-error .tag { color: #a12222; border-color: #a12222; }
  .sev-warning .tag { color: #9a6b00; border-color: #9a6b00; }
  .sev-info .tag { color: var(--muted); }
  footer { color: var(--muted); font-size: .85rem; margin-top: 3rem; }
</style>
</head>
<body>
<main>
  <h1><a href="${escapeHtml(site.url)}">${escapeHtml(site.host)}</a></h1>
  <div class="meta">${escapeHtml(when)} UTC · ${stats.crawled} page(s) crawled in ${(stats.durationMs / 1000).toFixed(1)}s · ${stats.errors} error page(s) · ${stats.blockedByRobots} blocked by robots.txt</div>
  <div class="score"><span class="total">${score.total}</span><span>/100</span><span class="grade">${score.grade}</span></div>
  ${notesHtml}

  <h2>Areas</h2>
  <table>
${categories}
  </table>

  ${files.length > 0 ? `<h2>Site files</h2>\n  <ul>${files.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}

  <h2>Findings</h2>
  ${report.issues.length === 0 ? '<p>Nothing to fix.</p>' : `<table>\n    <tr><th>Severity</th><th>Finding and fix</th><th class="num">Pages</th></tr>\n${issues}\n  </table>`}

  <h2>Pages</h2>
  <table>
    <tr><th class="num">Status</th><th>URL</th><th class="num">Words</th><th class="num">Findings</th></tr>
${pageRows}
  </table>

  <footer>Generated by seoforge from ${escapeHtml(site.url)}.</footer>
</main>
</body>
</html>
`;
}
