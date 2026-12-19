import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildSeo } from '../src/build.js';
import { ogImagePng } from '../src/og/index.js';
import { auditSite } from '../src/audit/index.js';
import { formatAudit } from '../src/audit/report.js';

const SITE_DIR = '/home/sandbox/demo/site';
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
  ],
  robots: { ai: 'allow-all' },
  validate: false,
});

for (const [path, content] of Object.entries(artifacts.files)) {
  write(path.replace(/^\//, ''), content);
}

// The OG card is drawn by the package itself.
const png = await ogImagePng({
  title: 'Everything a crawler reads, from one config',
  description: 'Sitemap, robots.txt, llms.txt, JSON-LD and Open Graph cards from one typed config, plus a live-site audit.',
  site: 'seoforge',
  domain: 'seoforge.saiff.cyou',
  theme: 'dark',
  accent: '#4ecb8b',
});
write('og.png', png as Uint8Array);

// Every rule the audit can report, read straight from the source.
const rulesSource = readFileSync('/home/sandbox/seoforge/src/audit/rules.ts', 'utf8');
const indexSource = readFileSync('/home/sandbox/seoforge/src/audit/index.ts', 'utf8');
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
  `<p class="hint">${codes.length} checks. The audit reports only what it finds on the pages it crawled.</p>`,
  '<div class="rules">',
  ...codes.map(([code, meta]) => `<div class="rule ${meta.severity}"><span>${code}</span><span>${meta.category}</span></div>`),
  '</div>',
].join('\n');

let html = readFileSync(join(SITE_DIR, 'index.template.html'), 'utf8');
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
    captured = JSON.parse(readFileSync('/home/sandbox/demo/captured.json', 'utf8'));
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
