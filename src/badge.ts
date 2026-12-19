import type { AuditReport } from './audit/types.js';

export interface BadgeOptions {
  /** Left side of the badge. Default `seo`. */
  label?: string;
  /** Right side. Defaults to the score and grade, e.g. `82/100 B`. */
  value?: string;
  /** Override the colour the grade would use. */
  color?: string;
}

const GRADE_COLOR: Record<AuditReport['score']['grade'], string> = {
  A: '#1f7a3d',
  B: '#4a7d1f',
  C: '#9a6b00',
  D: '#a34b00',
  F: '#a12222',
};

const FONT = 'font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"';

function width(text: string): number {
  return Math.round(text.length * 6.5 + 10);
}

/**
 * A shields-style SVG badge for a score. Commit it with the workflow, or serve
 * it from the site, and the repository shows how the site is doing.
 *
 * ```ts
 * const svg = scoreBadge(report); // <svg ...>seo | 82/100 B</svg>
 * ```
 */
export function scoreBadge(report: AuditReport, options: BadgeOptions = {}): string {
  const label = options.label ?? 'seo';
  const value = options.value ?? `${report.score.total}/100 ${report.score.grade}`;
  const color = options.color ?? GRADE_COLOR[report.score.grade];

  const labelWidth = width(label);
  const valueWidth = width(value);
  const total = labelWidth + valueWidth;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="20" role="img" aria-label="${label}: ${value}">
  <title>${label}: ${value}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${total}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="#555"/>
    <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${color}"/>
    <rect width="${total}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" ${FONT}>
    <text x="${labelWidth / 2}" y="14">${label}</text>
    <text x="${labelWidth + valueWidth / 2}" y="14">${value}</text>
  </g>
</svg>
`;
}
