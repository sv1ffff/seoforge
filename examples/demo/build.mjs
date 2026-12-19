// Builds the demo site: copies the pages, adds the generated head tags to each
// one, and writes sitemap.xml, robots.txt, llms.txt and llms-full.txt.
//
//   npm run build && npm run demo     (from the repo root)
//   npx serve examples/demo/out       (or any static server)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHead, buildSeo, injectHead } from 'seoforge';
import { seo } from './seo.config.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, 'out');

const artifacts = buildSeo(seo);

await mkdir(out, { recursive: true });

for (const [name, body] of Object.entries(artifacts.files)) {
  await writeFile(join(out, name), body, 'utf8');
}

for (const route of seo.routes) {
  const file = route.url === '/' ? 'index.html' : `${route.url.slice(1)}.html`;
  const source = await readFile(join(root, 'pages', file), 'utf8');
  const head = buildHead({
    site: seo.site,
    page: { url: route.url, title: route.title, description: route.description },
  });
  const html = injectHead(source, head, artifacts.jsonLd);
  await mkdir(dirname(join(out, file)), { recursive: true });
  await writeFile(join(out, file), html, 'utf8');
}

const count = Object.keys(artifacts.files).length;
console.log(`wrote ${count} generated files and ${seo.routes.length} pages to examples/demo/out`);

for (const issue of artifacts.issues) {
  console.log(`${issue.severity} ${issue.code}: ${issue.message}`);
}
