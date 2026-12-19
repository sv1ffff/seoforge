import type { AuditCategory, AuditIssue, AuditScore } from './types.js';
import { AUDIT_CATEGORIES, CATEGORY_MAX } from './types.js';

const BASE_DEDUCTION = { error: 20, warning: 9, info: 3 } as const;

function gradeFor(total: number): AuditScore['grade'] {
  if (total >= 90) return 'A';
  if (total >= 80) return 'B';
  if (total >= 70) return 'C';
  if (total >= 60) return 'D';
  return 'F';
}

/**
 * Turns issues into a score out of 100.
 *
 * Each issue costs points by severity, scaled by how much of the site it
 * affects: a missing canonical on one page of fifty still costs half the
 * deduction, because a page nobody can canonicalise is still a broken page.
 * A category can never go below zero, so one bad area cannot sink the rest.
 */
export function scoreAudit(issues: AuditIssue[], pageCount: number): AuditScore {
  const deductions: Record<AuditCategory, number> = {
    crawlability: 0,
    indexability: 0,
    'structured-data': 0,
    content: 0,
    social: 0,
    'answer-readiness': 0,
  };

  const total = Math.max(1, pageCount);

  for (const issue of issues) {
    const share = Math.min(1, Math.max(1, issue.count) / total);
    const cost = BASE_DEDUCTION[issue.severity] * (0.5 + 0.5 * share);
    deductions[issue.category] += cost;
  }

  const categories = {} as Record<AuditCategory, number>;
  let sum = 0;

  for (const category of AUDIT_CATEGORIES) {
    const max = CATEGORY_MAX[category];
    const lost = Math.min(max, Math.round(deductions[category]));
    categories[category] = max - lost;
    sum += categories[category];
    deductions[category] = lost;
  }

  const score = Math.max(0, Math.min(100, sum));
  return { total: score, grade: gradeFor(score), categories, deductions };
}
