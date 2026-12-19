import type { HeadResult } from './types.js';

const TITLE = /<title\b[^>]*>[\s\S]*?<\/title>\s*/i;
const CANONICAL = /<link\b[^>]*\brel=["']canonical["'][^>]*>\s*/i;

/**
 * Puts generated head tags into an HTML document, before `</head>`.
 *
 * A `<title>` or a canonical link already in the file is replaced instead of
 * added to, so the page never ends up with two of either. Returns the html
 * untouched when there is no `</head>` to insert into.
 *
 * ```ts
 * const { head, jsonLd } = buildSeo(options);
 * const page = injectHead(sourceHtml, head, jsonLd);
 * ```
 */
export function injectHead(html: string, head: HeadResult | string, jsonLd?: string): string {
  if (!html.includes('</head>')) return html;

  const tags = typeof head === 'string' ? head : head.html;
  const block = [tags.trim(), jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : '']
    .filter(Boolean)
    .join('\n');

  let next = html;
  if (/<title\b/i.test(tags)) next = next.replace(TITLE, '');
  if (/rel=["']canonical["']/i.test(tags)) next = next.replace(CANONICAL, '');

  return next.replace('</head>', `${block}\n  </head>`);
}
