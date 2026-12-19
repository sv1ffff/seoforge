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
