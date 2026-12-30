import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildSeo } from '../../../src/build.js';
import { listRules } from '../../../src/catalog.js';
import { auditSite } from '../../../src/audit/index.js';
import { formatAudit } from '../../../src/audit/report.js';

// Everything resolves from the repository root, which is where the README runs the build.
const SHOWCASE_DIR = join(process.cwd(), 'examples/showcase');
const SITE_DIR = join(SHOWCASE_DIR, 'site');
const CAPTURED_FILE = join(SHOWCASE_DIR, 'captured.json');
const ORIGIN = 'https://seoforge.saiff.cyou';
const liveUrl = process.argv[2];

function write(rel: string, content: string | Uint8Array): void {
  const path = join(SITE_DIR, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  console.log('wrote', rel, typeof content === 'string' ? content.length + ' chars' : content.length + ' bytes');
}

const artifacts = buildSeo({
  site: {
    name: 'seoforge',
    url: ORIGIN,
    description: 'Sitemaps, robots.txt, llms.txt, JSON-LD and Open Graph cards from one typed config, plus a CLI that audits a live site.',
    locale: 'en',
    logo: '/favicon.svg',
    image: '/og.png',
    sameAs: ['https://github.com/sv1ffff/seoforge', 'https://www.npmjs.com/package/seoforge'],
  },
  routes: [
    {
      url: '/',
      title: 'seoforge — sitemaps, robots, JSON-LD and an audit for the live site',
      description: 'One typed config writes your sitemap, robots.txt, llms.txt, JSON-LD, feeds and Open Graph cards. One command audits the live site and tells you what is wrong.',
      lastmod: new Date().toISOString().slice(0, 10),
      priority: 1,
    },
    {
      url: '/statistics',
      title: 'seoforge statistics: downloads, releases and the audit',
      description: 'The download figures npm has counted for seoforge, the release dates, and the audit score for this site, with the raw npm endpoint behind each number.',
      lastmod: new Date().toISOString().slice(0, 10),
      priority: 0.6,
    },
  ],
  robots: { ai: 'allow-all' },
  validate: false,
});

for (const [path, content] of Object.entries(artifacts.files)) {
  write(path.replace(/^\//, ''), content);
}

// The OG card is a designed asset in the site's own type and palette: brand/og-card.html,
// rendered at 1200x630 to brand/og-card.png. The build copies it into the site.
write('og.png', readFileSync(join(SHOWCASE_DIR, 'brand/og-card.png')));

// llms-full.txt is what a reader or an assistant asks for when it wants the whole
// documentation in one request. buildSeo puts the pages in it; every rule the
// package can report goes after them, from the catalogue the CLI reads, so a code
// in an audit report can be looked up without leaving the file. That includes the
// build-side rules the audit never reports, OG_IMAGE_MISSING among them.
const full = artifacts.files['llms-full.txt'] ?? '';
const ruleDocs = listRules()
  .map((rule) => `### ${rule.code} (${rule.source})\n\n${rule.what}\n\nWhy it matters: ${rule.why}\n\nHow to fix it: ${rule.fix}`)
  .join('\n\n');
write('llms-full.txt', `${full.trimEnd()}\n\n---\n\n## Every rule seoforge can report\n\n${ruleDocs}\n`);

// Every rule the audit can report, read straight from the source.
const rulesSource = readFileSync(join(process.cwd(), 'src/audit/rules.ts'), 'utf8');
const indexSource = readFileSync(join(process.cwd(), 'src/audit/index.ts'), 'utf8');
const seen = new Map<string, { category: string; severity: string }>();
const patterns = [
  /add\(\s*'([A-Z0-9_]+)',\s*'([a-z-]+)',\s*'(error|warning|info)'/g,
  /makeIssue\(\s*'([A-Z0-9_]+)',\s*'([a-z-]+)',\s*'(error|warning|info)'/g,
];
for (const pattern of patterns) {
  for (const source of [rulesSource, indexSource]) {
    for (const match of source.matchAll(pattern)) {
      seen.set(match[1]!, { category: match[2]!, severity: match[3]! });
    }
  }
}
const codes = [...seen.entries()].sort((a, b) => a[1].category.localeCompare(b[1].category) || a[0].localeCompare(b[0]));
console.log('rules found:', codes.length);

const rulesHtml = [
  `<p class="note rules-intro">${codes.length} checks. The audit reports only what it finds on the pages it crawled.</p>`,
  '<div class="rules">',
  ...codes.map(([code, meta]) => `<div class="rule ${meta.severity}"><span>${code}</span><span>${meta.category}</span></div>`),
  '</div>',
].join('\n');


interface PackageMeta {
  version: string;
  published: string;
}

/**
 * The published version, so the page never advertises an old one, and the date
 * of the first publish, so the download total starts where npm's own count
 * starts instead of at a date someone typed here.
 */
async function packageMeta(): Promise<PackageMeta> {
  let version = '0.0.0';
  try {
    version = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')).version as string;
  } catch {
    version = '0.0.0';
  }
  try {
    const response = await fetch('https://registry.npmjs.org/seoforge', { headers: { accept: 'application/json' } });
    if (!response.ok) return { version, published: '' };
    const data = (await response.json()) as { 'dist-tags'?: { latest?: string }; time?: { created?: string } };
    const published = data.time?.created ? data.time.created.slice(0, 10) : '';
    return { version: data['dist-tags']?.latest ?? version, published };
  } catch {
    return { version, published: '' };
  }
}

interface PromptSection {
  title: string;
  intro: string;
  footnote: string;
  prompts: Array<{ tool: string; text: string }>;
}

/**
 * Reads the AI prompts straight out of the README, so the page and the README
 * always carry the same words. The README wraps them in ai-prompts markers;
 * each "### Tool" heading inside owns one fenced code block, the prompt.
 */
function readPrompts(): PromptSection | undefined {
  // docs/ai-prompts.md is the source of truth; a test keeps the README section
  // identical to it, so either file gives the same words.
  let readme: string | undefined;
  for (const candidate of ['docs/ai-prompts.md', 'README.md']) {
    try {
      readme = readFileSync(join(process.cwd(), candidate), 'utf8');
      break;
    } catch {
      readme = undefined;
    }
  }
  if (!readme) return undefined;

  const lines = readme.split('\n');
  const start = lines.findIndex((line) => line.includes('<!-- ai-prompts:start -->'));
  const end = lines.findIndex((line) => line.includes('<!-- ai-prompts:end -->'));
  if (start < 0 || end < start) return undefined;

  // The heading that owns the block, and the prose between it and the marker.
  let headingIndex = -1;
  for (let i = start - 1; i >= 0; i -= 1) {
    if (/^#{1,3}\s/.test(lines[i]!)) {
      headingIndex = i;
      break;
    }
  }
  const title = headingIndex >= 0 ? lines[headingIndex]!.replace(/^#+\s*/, '').trim() : 'Prompts for your AI tool';
  const intro = (headingIndex >= 0 ? lines.slice(headingIndex + 1, start) : []).join('\n').trim();

  // Anything between the end marker and the next heading belongs to the section.
  const footnoteLines: string[] = [];
  for (let i = end + 1; i < lines.length; i += 1) {
    if (/^#{1,6}\s/.test(lines[i]!)) break;
    footnoteLines.push(lines[i]!);
  }

  const blocks: Array<{ tool: string; lines: string[] }> = [];
  let current: { tool: string; lines: string[] } | undefined;
  for (const line of lines.slice(start + 1, end)) {
    const sub = line.match(/^###\s+(.+)$/);
    if (sub) {
      if (current) blocks.push(current);
      current = { tool: sub[1]!.trim(), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) blocks.push(current);

  const prompts = blocks
    .map((block) => {
      const text = block.lines.join('\n').trim();
      const fence = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
      return { tool: block.tool, text: (fence ? fence[1]! : text).trim() };
    })
    .filter((prompt) => prompt.text.length > 0);

  if (prompts.length === 0) return undefined;

  let footnote = footnoteLines.join('\n').trim();
  if (!footnote) {
    try {
      const readmeLines = readFileSync(join(process.cwd(), 'README.md'), 'utf8').split('\n');
      const readmeEnd = readmeLines.findIndex((line) => line.includes('<!-- ai-prompts:end -->'));
      if (readmeEnd >= 0) {
        const collected: string[] = [];
        for (let i = readmeEnd + 1; i < readmeLines.length; i += 1) {
          if (/^#{1,6}\s/.test(readmeLines[i]!)) break;
          collected.push(readmeLines[i]!);
        }
        footnote = collected.join('\n').trim();
      }
    } catch {
      footnote = '';
    }
  }

  return { title, intro, footnote, prompts };
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Renders README prose: paragraphs, and "- " lines as a list. */
function renderProse(text: string): string {
  const inline = (value: string) =>
    escapeHtmlText(value).replace(/`([^`]+)`/g, '<code>$1</code>');
  const out: string[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      out.push(`<p>${inline(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length > 0) {
      out.push(`<ul class="prompt-notes">${list.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`);
      list = [];
    }
  };

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') {
      flushParagraph();
      flushList();
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      list.push(bullet[1]!);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return out.join('\n    ');
}

function renderPrompts(section: PromptSection): string {
  const intro = section.intro ? renderProse(section.intro) : '';
  const prompts = section.prompts
    .map((prompt, index) => {
      const id = `prompt-${index}`;
      return `  <div class="prompt">
    <div class="prompt-head"><h3>${escapeHtmlText(prompt.tool)}</h3><button type="button" class="copy-prompt" data-copy-target="#${id}">Copy</button></div>
    <pre><code id="${id}">${escapeHtmlText(prompt.text)}</code></pre>
  </div>`;
    })
    .join('\n');
  const footnote = section.footnote ? `  <div class="prompt-foot">${renderProse(section.footnote)}</div>` : '';
  return `  <h2 id="prompts">${escapeHtmlText(section.title)}</h2>
${intro}
${prompts}
${footnote}`;
}

const meta = await packageMeta();
let html = readFileSync(join(SITE_DIR, 'index.template.html'), 'utf8');
html = html.replace(/<!--VERSION-->/g, meta.version);
html = html.replace(/<!--PUBLISHED-->/g, meta.published);
html = html.replace(/<!--CHECKCOUNT-->/g, String(codes.length));
const promptSection = readPrompts();
html = html.replace('<!--PROMPTS-->', promptSection ? renderPrompts(promptSection) : '');
console.log('prompts:', promptSection ? promptSection.prompts.map((prompt) => prompt.tool).join(', ') : 'none in README yet');
html = html.replace('<!--RULES-->', rulesHtml);

// A real run of the CLI against the deployed site, if we have one.
if (liveUrl) {
  const report = await auditSite(liveUrl, { maxPages: 5 });
  const text = formatAudit(report).split('\n').slice(0, 6).join('\n');
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^(Score .*)$/m, '<span class="score-line">$1</span>');
  html = html.replace('<!--TERMINAL-->', `<span class="c">$ npx seoforge audit ${liveUrl}</span>\n${escaped}\n<span class="c">…</span>`);
  html = html.replace(
    '<!--SELFSCORE-->',
    `This page was audited with seoforge: ${report.score.total}/100 (${report.score.grade}), ${report.stats.crawled} pages.`,
  );
  console.log('terminal + self score injected:', report.score.total, report.score.grade);
} else {
  let captured: { url: string; score: number; grade: string; pages: number; terminal: string } | undefined;
  try {
    captured = JSON.parse(readFileSync(CAPTURED_FILE, 'utf8'));
  } catch {
    captured = undefined;
  }
  if (captured) {
    const escaped = captured.terminal
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/^(Score .*)$/m, '<span class="score-line">$1</span>');
    html = html.replace(
      '<!--TERMINAL-->',
      `<span class="c">$ npx seoforge audit ${captured.url}</span>\n${escaped}\n<span class="c">…</span>`,
    );
    html = html.replace(
      '<!--SELFSCORE-->',
      `This page was audited with seoforge: ${captured.score}/100 (${captured.grade}), ${captured.pages} page.`,
    );
  } else {
    html = html.replace(
      '<!--TERMINAL-->',
      '<span class="c">$ npx seoforge audit https://your-site.com</span>\nSEO audit of https://your-site.com\nScore 82/100 (B)  12 pages in 3.4s\n\ncrawlability       18/20  ########--\nindexability       21/25  ########--\nstructured-data     9/15  ######----',
    );
  }
}

writeFileSync(join(SITE_DIR, 'index.html'), html);
console.log('index.html updated', html.length);
