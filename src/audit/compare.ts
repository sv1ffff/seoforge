import type { AuditCategory, AuditIssue, AuditReport } from './types.js';
import { AUDIT_CATEGORIES } from './types.js';

export interface ScoreChange {
  before: number;
  after: number;
  delta: number;
}

export interface AuditComparison {
  /** The two reports, by when they ran. */
  before: { url: string; startedAt: string; score: number };
  after: { url: string; startedAt: string; score: number };
  score: ScoreChange;
  categories: Record<AuditCategory, ScoreChange>;
  /** Codes that were reported before and are gone now. */
  fixed: AuditIssue[];
  /** Codes that are new since the last run. */
  introduced: AuditIssue[];
  /** Codes that got worse: same code, more pages or a higher severity. */
  worsened: AuditIssue[];
  /** True when the score dropped or something new appeared at error level. */
  regressed: boolean;
}

const SEVERITY_RANK: Record<AuditIssue['severity'], number> = { info: 0, warning: 1, error: 2 };

function byCode(issues: AuditIssue[]): Map<string, AuditIssue> {
  const map = new Map<string, AuditIssue>();
  for (const issue of issues) map.set(issue.code, issue);
  return map;
}

function weight(issue: AuditIssue): number {
  return (issue.count || issue.pages.length || 1) * (SEVERITY_RANK[issue.severity] + 1);
}

/**
 * Compares two audits of the same site: what the score did, what was fixed and
 * what is new. Built for a deploy check, where the interesting question is
 * whether this change made anything worse.
 *
 * ```ts
 * const comparison = compareAudits(previousReport, currentReport);
 * if (comparison.regressed) process.exit(1);
 * ```
 */
export function compareAudits(before: AuditReport, after: AuditReport): AuditComparison {
  const previous = byCode(before.issues);
  const current = byCode(after.issues);

  const fixed = [...previous.values()].filter((issue) => !current.has(issue.code));
  const introduced = [...current.values()].filter((issue) => !previous.has(issue.code));
  const worsened = [...current.values()].filter((issue) => {
    const earlier = previous.get(issue.code);
    if (!earlier) return false;
    return SEVERITY_RANK[issue.severity] > SEVERITY_RANK[earlier.severity] || weight(issue) > weight(earlier);
  });

  const categories = Object.fromEntries(
    AUDIT_CATEGORIES.map((category) => {
      const beforeScore = before.score.categories[category];
      const afterScore = after.score.categories[category];
      return [category, { before: beforeScore, after: afterScore, delta: afterScore - beforeScore }];
    }),
  ) as Record<AuditCategory, ScoreChange>;

  const score = { before: before.score.total, after: after.score.total, delta: after.score.total - before.score.total };
  const regressed = score.delta < 0 || introduced.some((issue) => issue.severity === 'error');

  return {
    before: { url: before.site.url, startedAt: before.startedAt, score: before.score.total },
    after: { url: after.site.url, startedAt: after.startedAt, score: after.score.total },
    score,
    categories,
    fixed,
    introduced,
    worsened,
    regressed,
  };
}

/** The comparison as a few lines, for a terminal or a job summary. */
export function formatComparison(comparison: AuditComparison): string {
  const { before, after, score } = comparison;
  const sign = score.delta > 0 ? '+' : '';
  const lines = [
    `SEO score ${before.score} -> ${after.score} (${sign}${score.delta}) for ${after.url}`,
    comparison.regressed ? 'Regression: yes' : 'Regression: no',
  ];

  if (comparison.fixed.length > 0) lines.push(`Fixed: ${comparison.fixed.map((issue) => issue.code).join(', ')}`);
  if (comparison.introduced.length > 0) lines.push(`New: ${comparison.introduced.map((issue) => issue.code).join(', ')}`);
  if (comparison.worsened.length > 0) lines.push(`Worse: ${comparison.worsened.map((issue) => issue.code).join(', ')}`);

  return lines.join('\n');
}
