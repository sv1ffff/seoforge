import type { JsonLdNode } from './types.js';
import { decodeEntities } from './check.js';

export interface FaqEntry {
  question: string;
  answer: string;
}

const QUESTION_START = /^(how|what|why|when|where|who|which|can|do|does|is|are|should|will)\b/i;

function text(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Questions a page already answers, taken from headings that are phrased as
 * questions and the paragraph under each one. Nothing is invented: a heading
 * that is not a question, or one with no paragraph under it, is skipped.
 *
 * ```ts
 * const items = faqFromHtml(html);
 * faqPage({ items }); // FAQPage JSON-LD
 * ```
 */
export function faqFromHtml(html: string): FaqEntry[] {
  const items: FaqEntry[] = [];
  const pattern = /<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[1-6]\b|$)/gi;

  for (const match of html.matchAll(pattern)) {
    const question = text(String(match[2]));
    const paragraph = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(String(match[3]));
    if (!question || !paragraph) continue;
    const isQuestion = question.endsWith('?') || QUESTION_START.test(question);
    if (!isQuestion) continue;
    const answer = text(String(paragraph[1]));
    if (answer.length < 20) continue;
    items.push({ question, answer });
  }

  return items;
}

/** The same questions as a schema.org FAQPage node, ready for the graph. */
export function faqNode(items: FaqEntry[], options: { url?: string; id?: string } = {}): JsonLdNode {
  const node: JsonLdNode = {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
  if (options.url) node.url = options.url;
  if (options.id) node['@id'] = options.id;
  return node;
}
