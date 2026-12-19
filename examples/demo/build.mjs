// Builds the demo site: copies the pages, adds the generated head tags to each
// one, and writes sitemap.xml, robots.txt, llms.txt and llms-full.txt.
//
//   npm run build && npm run demo     (from the repo root)
//   npx serve examples/demo/out       (or any static server)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHead, buildSeo, injectHead, ogImagePng } from 'seoforge';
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

// One Open Graph card per page, drawn from the same config.
const ogDir = join(out, 'og');
await mkdir(ogDir, { recursive: true });
for (const route of seo.routes) {
  const name = route.url === '/' ? 'home' : route.url.replace(/^\//, '').replace(/\//g, '-');
  const png = await ogImagePng({
    title: route.title,
    ...(route.description ? { description: route.description } : {}),
    site: seo.site.name,
    domain: new URL(seo.site.url).host,
  });
  await writeFile(join(ogDir, `${name}.png`), png);
}

const count = Object.keys(artifacts.files).length;
console.log(`wrote ${count} generated files, ${seo.routes.length} pages and ${seo.routes.length} cards to examples/demo/out`);

for (const issue of artifacts.issues) {
  console.log(`${issue.severity} ${issue.code}: ${issue.message}`);
}
