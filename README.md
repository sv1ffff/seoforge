# seoforge

Sitemaps, robots.txt, llms.txt, JSON-LD and head tags from one typed config, plus a CLI that audits a live site and tells you what is wrong.

Every site ends up needing the same handful of files, and they are usually hand-written per project, then left to drift: a sitemap that still lists a deleted page, a canonical that lost its domain, hreflang tags pointing at each other in a loop. `seoforge` takes one description of your site and emits all of it, consistently, with checks that catch the mistakes that quietly cost traffic.

It also looks at what you shipped. `npx seoforge audit https://example.com` crawls the site, scores it out of 100 across six areas, and lists every problem with the fix. `npx seoforge check https://example.com/pricing` does the same for a single page.

It also makes the images and checks that go with a page: Open Graph cards drawn from the title, per-crawler rules for AI, a JSON-LD check that knows what each type requires, and site presets so a shop, a blog, a SaaS and a docs site start from the right defaults.

Zero runtime dependencies. Everything is a plain function that returns strings, so it fits a build script, a route handler or a test.

## Install

```bash
npm install seoforge
```

Node 18.17 or newer. ESM and CommonJS. The core entry has no Node imports, so it also runs in edge functions and the browser.

## Sixty seconds

```bash
npx seoforge init --url https://your-site.com
```

That writes `seo.config.mjs`, with the site name, description and page list filled in from the live page. Open it, fix the route list, then:

```bash
npx seoforge build --config seo.config.mjs --out public
npx seoforge audit https://your-site.com
```

`build` writes `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt` into `public`, and refuses to write when the checks find an error. `audit` tells you what the live site still gets wrong. Both exit non-zero on failure, so they fit in CI.

The config file is a plain object. Here is the whole shape:

```js
// seo.config.mjs
export const seo = {
  site: {
    name: 'Harbor Lane Coffee',
    url: 'https://harborlane.example',
    description: 'Small-batch coffee roasted in Portsmouth, New Hampshire.',
    locale: 'en-US',
    logo: '/images/logo.png',
    twitter: '@harborlane',
    sameAs: ['https://instagram.com/harborlane'],
  },
  routes: [
    { url: '/', title: 'Home', description: 'Coffee roasted weekly.', lastmod: '2026-12-18', priority: 1 },
    { url: '/shop', title: 'Shop', description: 'Bags and subscriptions.', lastmod: '2026-12-17', changefreq: 'daily' },
  ],
  robots: { ai: 'deny-training' },
  page: { url: '/', title: 'Harbor Lane Coffee', description: 'Coffee roasted weekly in Portsmouth.' },
};
```

From code, the same object goes into one call:

```ts
import { buildSeo } from 'seoforge';
import { seo } from './seo.config.mjs';

const artifacts = buildSeo(seo);

artifacts.files; // { 'sitemap.xml': '...', 'robots.txt': '...', 'llms.txt': '...', 'llms-full.txt': '...' }
artifacts.head.html; // <title>, canonical, hreflang, Open Graph, Twitter, robots meta
artifacts.jsonLd; // the JSON-LD graph, serialized
artifacts.issues; // [{ code: 'MISSING_LASTMOD', severity: 'warning', ... }]
```

There is a runnable demo in `examples/demo`: three plain HTML pages, one config file, one build script. `npm run build && npm run demo` writes a full site to `examples/demo/out`, with the head tags injected into each page.

## The CLI

```bash
npx seoforge init --url https://example.com
npx seoforge build --config seo.config.mjs --out public
npx seoforge audit https://example.com --min-score 85
npx seoforge check https://example.com/pricing
```

### `build`

Reads a config file (default export, `seoConfig`, `config`, `seo`, or a function returning one), writes every artifact, prints the issues, exits 1 if any of them is an error. On an error it writes nothing, so a broken canonical cannot reach the next deploy; `--force` overrides that. Flags: `--config`, `--out`, `--json`, `--quiet`, `--force`.

### `audit`

Crawls a site and scores it. This is real output, against nodejs.org:

```
SEO audit of https://nodejs.org
Score 61/100 (D)  18 pages in 1.3s

Crawlability     15/20  [########--]
Indexability     18/25  [#######---]
Structured data   6/15  [####------]
Content           4/20  [##--------]
Social            8/10  [########--]
Answer readiness 10/10  [##########]

Site files
  WARNING SITEMAP_MISSING_URLS: 11 crawlable page(s) are not in the sitemap.
  WARNING DUPLICATE_TITLE: 4 title(s) are used on more than one page.

Fixes, highest impact first
1. [warning] JSONLD_MISSING: The page has no JSON-LD.  (structured data)
   fix: Describe the page with schema.org: Organization and WebSite on the home page, Article on posts, Product on products.
   pages: https://nodejs.org/, https://nodejs.org/en, https://nodejs.org/learn and 15 more
   Structured data lost 9 points in total.
2. [warning] SITEMAP_MISSING_URLS: 11 crawlable page(s) are not in the sitemap.  (indexability)
   fix: List every page you want indexed in the sitemap, or drop the ones you do not.
```

Flags: `--max-pages <n>` (default 25), `--concurrency <n>` (default 4), `--min-score <n>` (exit 1 below it), `--markdown <file>` (Markdown report, handy for a pull request), `--html <file>` (self-contained HTML report, opens in a browser or an email), `--json`, `--no-site-files`, `--quiet`.

Exit codes: 0 clean, 1 below `--min-score` or the crawl found an error, 2 the URL was unusable.

### `check`

Fetches one page and reports what is wrong with it, using the same validators as the build, plus the site files when they are reachable:

```
200 https://example.com/pricing
  title: Pricing | Example
  canonical: https://example.com/pricing
  hreflang: en, ar, x-default
  json-ld: 2 block(s)
  robotsTxt: ok sitemaps: https://example.com/sitemap.xml; named agents: 3
  sitemap: ok 128 URLs
  llmsTxt: ok has a heading

Issues:
  WARNING CANONICAL_POINTS_ELSEWHERE: This page declares "https://example.com/pricing/" as its canonical, so this URL is a duplicate.
```

`--json` prints the report as JSON, `--no-site-files` skips robots.txt, the sitemap and llms.txt, `--timeout <ms>` raises the limit. A sitemap index is followed to its children before the page is looked up.

## Frameworks

### Next.js App Router

```ts
// lib/seo.ts
import type { BuildSeoOptions } from 'seoforge';
export const seoConfig: BuildSeoOptions = { /* the config above */ };
```

```ts
// app/layout.tsx
import type { Metadata } from 'next';
import { nextMetadata } from 'seoforge/next';
import { seoConfig } from '@/lib/seo';

export const metadata: Metadata = nextMetadata(seoConfig);
```

```ts
// app/sitemap.ts
import { nextSitemapEntries } from 'seoforge/next';
import { seoConfig } from '@/lib/seo';

export default function sitemap() {
  return nextSitemapEntries(seoConfig);
}
```

```ts
// app/robots.txt/route.ts
import { robotsHandler } from 'seoforge/next';
import { seoConfig } from '@/lib/seo';

export const GET = robotsHandler(seoConfig);
```

```ts
// app/llms.txt/route.ts
import { llmsTxtHandler } from 'seoforge/next';
import { seoConfig } from '@/lib/seo';

export const GET = llmsTxtHandler(seoConfig);
```

Pick one way to serve the sitemap. `app/sitemap.ts` and `app/sitemap.xml/route.ts` cannot both exist: Next uses the file route and ignores the other one, without a warning. Use `sitemapHandler(seoConfig)` in `app/sitemap.xml/route.ts` instead when you want the XML byte for byte.

For per-page metadata, call `nextMetadata({ ...seoConfig, page: { url: '/pricing', title: 'Pricing' } })` from that page's `generateMetadata`.

### Vite

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { seoPlugin } from 'seoforge/vite';
import { seoConfig } from './seo.config';

export default defineConfig({
  plugins: [seoPlugin(seoConfig)],
});
```

The plugin writes the files into `build.outDir` after the bundle finishes, and serves the same content from the dev server, so `/robots.txt` exists while you work.

When the config has a `page`, the plugin also puts the generated head tags and JSON-LD into `index.html`, replacing the `<title>` and canonical that were already there instead of adding a second one. Turn that off with `injectHead: false`. For a multi-page app, call `buildHead` per page or use `injectHead` yourself.

`seoforge/vite` types reference `vite`, an optional peer dependency. Projects that never import that entry do not need it installed.

### Astro

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import { seoIntegration } from 'seoforge/astro';
import { seo } from './seo.config.mjs';

export default defineConfig({
  integrations: [seoIntegration(seo)],
});
```

The integration writes the four files into the build output in `astro:build:done`. For a page's head tags, use `buildHead` in your layout, or `injectHead` on the rendered HTML.

For SSR output the hook does not run. Serve the files from endpoints instead:

```ts
// src/pages/sitemap.xml.ts
import { createSeoHandlers } from 'seoforge/http';
import { seo } from '../../seo.config.mjs';

const handlers = createSeoHandlers(seo);

export const GET = handlers.sitemap;
```

### Nuxt

```ts
// nuxt.config.ts
import { seoModule } from 'seoforge/nuxt';
import { seo } from './seo.config.mjs';

export default defineNuxtConfig({
  modules: [seoModule(seo)],
});
```

The module hooks Nitro's `nitro:build:public-assets` and writes the files next to the public assets, so they land in the output directory on both static and server builds.

### SvelteKit

```ts
// src/routes/sitemap.xml/+server.ts
import { createSeoHandlers } from 'seoforge/http';
import { seo } from '$lib/seo';

const handlers = createSeoHandlers(seo);

export const GET = handlers.sitemap;
```

The same three lines work for `robots.txt` and `llms.txt`. Add `export const prerender = true` to write them at build time instead of on every request.

### Remix

```ts
// app/root.tsx
import type { MetaFunction } from '@remix-run/node';
import { buildHead } from 'seoforge';
import { seo } from '~/seo';

export const meta: MetaFunction = ({ location }) => {
  const head = buildHead({ site: seo.site, page: { url: location.pathname, title: seo.site.name } });
  return [
    { title: head.title },
    ...head.tags
      .filter((tag) => tag.tag === 'meta' && tag.content)
      .map((tag) => (tag.name ? { name: tag.name, content: tag.content! } : { property: tag.property!, content: tag.content! })),
  ];
};
```

Write the four files from a build script with `generateSeo` from `seoforge/node`.

### Anywhere else

`buildSeo` is pure. In an edge function, a Cloudflare Worker, a CLI or a test, call it and return the strings. `createSeoHandlers` from `seoforge/http` covers anything that turns a `Request` into a `Response`.

## What the output looks like

### sitemap.xml

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url>
  <loc>https://harborlane.example/shop</loc>
  <lastmod>2026-12-17T09:30:00.000Z</lastmod>
  <changefreq>daily</changefreq>
  <priority>0.9</priority>
  <xhtml:link rel="alternate" hreflang="en" href="https://harborlane.example/shop"/>
  <xhtml:link rel="alternate" hreflang="ar" href="https://harborlane.example/ar/shop"/>
  <xhtml:link rel="alternate" hreflang="x-default" href="https://harborlane.example/shop"/>
</url>
</urlset>
```

Relative paths are resolved against `site.url`, duplicates are dropped, and `&` in a query string becomes `&amp;` so the document still parses. Namespaces are only declared when something uses them. Past 50,000 URLs it switches to a sitemap index with numbered chunks.

### robots.txt

```
# robots.txt for https://harborlane.example

# AI crawlers
# training crawlers blocked, search and user-request fetchers allowed
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: CCBot
Disallow: /

User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: PerplexityBot
Allow: /

User-agent: *
Allow: /
Disallow: /admin

Sitemap: https://harborlane.example/sitemap.xml
```

### llms.txt

```markdown
# Harbor Lane Coffee

> Small-batch coffee roasted in Portsmouth, New Hampshire.

## Shop

- [Shop coffee](https://harborlane.example/shop): Single origin bags, blends and subscriptions.
- [Ethiopia Guji](https://harborlane.example/shop/ethiopia-guji): Washed heirloom lots from Guji, roasted for filter.
```

`llms-full.txt` carries the same structure with each page's text inlined, for readers that want the whole thing in one file.

### JSON-LD

```json
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": "https://harborlane.example#organization", "name": "Harbor Lane Coffee" },
    { "@type": "WebSite", "@id": "https://harborlane.example#website", "name": "Harbor Lane Coffee" }
  ]
}
```

## API

### `buildSeo(options)`

| Option | Type | Notes |
| --- | --- | --- |
| `site` | `SiteInfo` | Required. `name` and `url` are required fields. |
| `routes` | `RouteEntry[]` | Drives the sitemap, llms.txt and llms-full.txt. |
| `page` | `PageMeta` | Page for the generated head tags. Defaults to the home page. |
| `robots` | `RobotsOptions` | See below. |
| `llms` | `LlmsOptions` | `summary`, `details`, or explicit `sections`. |
| `organization` | `OrganizationInput \| false` | Extra Organization node, or `false` to skip the default one. |
| `webSite` | `WebSiteInput \| false` | Same, for the WebSite node. |
| `graph` | `JsonLdNode[]` | Extra nodes merged into the graph. |
| `robotsMeta` | `RobotsMetaOptions` | Snippet limits for the head robots tag. |
| `sitemap` | `Partial<SitemapOptions>` | Trailing slash policy, defaults, index file name. |
| `validate` | `boolean` | Runs the checks. Default `true`. |

Returns `SeoArtifacts`: `sitemap`, `sitemapIndex` (only when split), `robots`, `llmsTxt`, `llmsFullTxt`, `jsonLd`, `head`, `files`, `issues`.

### Routes

```ts
{
  url: '/shop',                 // path or absolute URL
  title: 'Shop coffee',         // used by llms.txt, and as a fallback elsewhere
  description: 'Bags and subscriptions.',
  lastmod: '2026-12-17',        // string or Date, emitted as <lastmod>
  changefreq: 'daily',
  priority: 0.9,
  images: [{ url: '/shop.jpg', title: 'Coffee on a shelf', caption: 'Roasted this week' }],
  alternates: { en: '/shop', ar: '/ar/shop', 'x-default': '/shop' },
  section: 'Shop',              // llms.txt heading
  content: 'Full page text.',   // llms-full.txt only
  exclude: true,                // keep it out of the sitemap and llms files
  noindex: true,                // marks the page noindex in head tags
}
```

### Sitemap

`buildSitemap(options)` returns one document. `buildSitemapFiles(options)` returns `{ files, entry, urlCount }` and handles the 50,000 URL split. `sitemapUrls(options)` gives you the resolved list, which is handy in tests.

Options: `siteUrl`, `routes`, `defaultChangefreq`, `defaultPriority`, `pretty` (default true), `includeAlternates` (default true), `trailingSlash` (`preserve`, `always`, `never`), `indexFileName`.

### robots.txt

`buildRobots(options)` returns the file. `buildRobotsWithMeta(options)` also reports any crawler names it did not recognize.

`ai` takes one of:

- `'allow-all'`: no AI-specific rules.
- `'deny-training'`: block crawlers that collect training data, keep search crawlers and user-triggered fetchers open.
- `'deny-all'`: block every known AI crawler.
- A map, per crawler or per vendor, with a rule each:

```ts
robots: {
  ai: {
    OpenAI: 'deny',                       // every crawler OpenAI runs
    PerplexityBot: 'allow',
    GPTBot: { allow: ['/blog'], disallow: ['/admin'], crawlDelay: 10 },
  },
}
```

Vendor names expand to the crawlers that vendor runs, `aiCrawlerVendors()` lists them, and `crawlersByPurpose('training')` gives you the tokens behind each preset. Set `llms: { crawlerPolicy: true }` to write the same decision into `llms.txt` and `llms-full.txt` as a "Crawler policy" section, so the two files cannot disagree.

`AI_CRAWLERS` is the list behind those presets, each entry tagged `training`, `search` or `user`. `aiCrawlerGroups(policy)` gives you the groups directly if you want to assemble your own file.

### llms.txt

`buildLlmsTxt({ site, routes, llms })` and `buildLlmsFullTxt(...)`. Pages without a title are skipped unless you set `llms.includeUntitled`. Sections come from `route.section`, in the order they first appear.

### Feeds

`buildRssFeed(options)` and `buildAtomFeed(options)` turn the same route list into a feed. Items are sorted newest first, undated routes are dropped unless you set `requireDate: false`, and `limit` caps the count.

```ts
import { buildRssFeed } from 'seoforge';

const xml = buildRssFeed({
  site,
  routes,
  feedUrl: '/feed.xml',
  author: { name: 'Dana Whitfield', email: 'dana@harborlane.example' },
});
```

`itemsFromRoutes(site, routes)` gives you the intermediate list if you want to filter or reorder it before building.

### JSON-LD

Builders return plain objects, so you can spread them, store them, or assert on them in tests:

```ts
import {
  organization,
  webSite,
  breadcrumbList,
  article,
  product,
  offer,
  faqPage,
  localBusiness,
  softwareApplication,
  itemList,
  event,
  videoObject,
} from 'seoforge';
```

`jsonLdGraph([...nodes])` wraps them in one `@context` and merges nodes that share an `@id`. `serializeJsonLd(value)` escapes `<` so a string in your data can never close the script tag. `jsonLdScriptTag(value)` gives you the full tag.

Every builder takes typed input: `Organization` with `logo`, `sameAs` and founders, `WebSite`, `BreadcrumbList`, `Article` (plus `BlogPosting`, `NewsArticle`, `TechArticle`), `Product` with `Offer` and `AggregateRating`, `FAQPage`, `LocalBusiness` with opening hours, `SoftwareApplication` (or `WebApplication` / `MobileApplication`), `ItemList`, `Event` with performers and offers, and `VideoObject`. Relative image and logo paths are resolved against the node's own URL.

### Checking JSON-LD

`validateJsonLd(graph)` knows the required and recommended properties for the common types, and checks dates, absolute URLs and prices:

```ts
import { jsonLdGraph, product, validateJsonLd } from 'seoforge';

const graph = jsonLdGraph([product({ name: 'Guji', url: 'https://harborlane.example/guji' })]);
const issues = validateJsonLd(graph);
// [{ code: 'JSONLD_MISSING_RECOMMENDED', severity: 'warning', path: 'offers', message: 'Product has no offers. ...' }]
```

It covers Organization, WebSite, Person, BreadcrumbList, Article and its subtypes, Product, Offer, AggregateOffer, AggregateRating, FAQPage, Question, Answer, Event, Place, VideoObject, LocalBusiness, SoftwareApplication, ItemList, Service and Recipe. `buildSeo({ jsonLdChecks: true })` folds the findings into `artifacts.issues`.

### Head tags

`buildHead({ site, page })` returns `tags` (an array of tag descriptors), `html` (the rendered block), `canonical`, `alternates`, `robots` and `title`. The robots tag always includes `max-snippet:-1, max-image-preview:large, max-video-preview:-1` unless you override them.

`injectHead(html, head, jsonLd?)` puts that block into a document before `</head>`. A `<title>` or canonical link already in the file is replaced, so a page never carries two of either:

```ts
import { buildHead, injectHead } from 'seoforge';

const head = buildHead({ site, page: { url: '/pricing', title: 'Pricing' } });
const html = injectHead(template, head);
```

### Route handlers

`createSeoHandlers(config)` from `seoforge/http` returns `{ sitemap, robots, llmsTxt, llmsFullTxt, jsonLdScript }`, each a function that returns a `Response` with the right content type and a cache header. Artifacts are built once per config object and reused, so a hot route does not rebuild the sitemap on every request.

```ts
const handlers = createSeoHandlers(seo);
export const GET = handlers.robots;
```

### Writing files

`generateSeo({ ...config, outDir })` from `seoforge/node` builds and writes in one call, returning `{ artifacts, written }`. `writeSeoFiles(artifacts, outDir, options)` does the writing on its own if you already have the artifacts.

### Validation

`validateSeo({ site, routes, head, jsonLd, artifacts })` returns `Issue[]`, each with `code`, `severity`, `message` and an optional `path`. `isClean(issues)` is true when nothing is at error level. `formatIssues(issues)` prints one line per issue.

| Code | What it catches |
| --- | --- |
| `RELATIVE_CANONICAL` | A canonical without a domain. Search engines ignore these. |
| `MISSING_LASTMOD` | Sitemap entries with no date, so crawlers cannot tell what changed. |
| `INVALID_LASTMOD` | A date string that does not parse. |
| `HREFLANG_MISSING_SELF` | An hreflang set that does not reference the page itself. Google drops the whole set. |
| `HREFLANG_MISSING_XDEFAULT` | No `x-default` for visitors whose language you do not publish. |
| `HREFLANG_INVALID_CODE` | Something like `english` where `en` belongs. |
| `DUPLICATE_JSONLD_ID` | Two nodes with the same `@id`. Parsers merge them unpredictably. |
| `JSONLD_MISSING_TYPE` | A node with no `@type`, which no parser can use. |
| `SITEMAP_TOO_LARGE` | More than 50,000 URLs in one file. |
| `SITEMAP_RELATIVE_LOC` | A `<loc>` without a domain. |
| `ROBOTS_BLOCKS_ALL` | `Disallow: /` with no allow rule, which deindexes the site. |
| `ROBOTS_MISSING_SITEMAP` | No `Sitemap:` line. |
| `NOINDEX_IN_SITEMAP` | A page marked noindex that is still listed. |
| `TITLE_TOO_LONG` | Titles that will be cut in results. |
| `DESCRIPTION_TOO_LONG` | Descriptions past the usual cut-off. |
| `OG_IMAGE_MISSING` | Links that will share as a blank card. |

There are a dozen more at `info` level. Nothing throws: `buildSeo` puts the results on `artifacts.issues` and leaves the decision to you.

## Between deploys

`compareAudits(before, after)` reads two reports and answers the question a deploy check should ask: did this change make anything worse?

```ts
import { compareAudits, formatComparison } from 'seoforge';

const comparison = compareAudits(previousReport, currentReport);
console.log(formatComparison(comparison));
// SEO score 82 -> 74 (-8) for https://harborlane.example
// Regression: yes
// New: CANONICAL_MISSING
```

It reports the score and category deltas, what was fixed, what is new, and what got worse without changing its code. `regressed` is true when the score dropped or something new appeared at error level. The CLI does the same with files:

```bash
npx seoforge audit https://your-site.com --save-baseline seo-baseline.json
npx seoforge audit https://your-site.com --baseline seo-baseline.json --fail-on-regression
```

`--badge badge.svg` writes a shields-style SVG with the score and the grade, for a README that tells the truth about the site it links to.

### Watching a site on a schedule

The action takes `baseline` and `save-baseline`, so a nightly run can fail when the site gets worse, and a scheduled failure is what GitHub emails the owner about:

```yaml
name: SEO watch
on:
  schedule: [{ cron: '0 6 * * *' }]
  workflow_dispatch:

jobs:
  watch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: sv1ffff/seoforge@v1
        with:
          url: https://your-site.com
          min-score: 80
          baseline: .seo/baseline.json
          save-baseline: .seo/baseline.json
      - name: Keep the new baseline
        if: always()
        uses: actions/cache@v4
        with:
          path: .seo
          key: seo-baseline
```

The step summary gets the score, the delta, the new findings and the fixed ones, so the email links to something readable.

## IndexNow

Bing, Yandex, Seznam and Naver read IndexNow, so a page you just published can be picked up in minutes instead of at the next crawl. Host the key file first:

```ts
import { indexNowKeyFile, submitIndexNow } from 'seoforge';

const { path, body } = indexNowKeyFile(process.env.INDEXNOW_KEY);
// write `body` to `path` on the site, e.g. public/1a2b3c4d5e6f.txt

const result = await submitIndexNow({ key: process.env.INDEXNOW_KEY, urls: changedUrls });
```

From a shell, after a deploy:

```bash
npx seoforge indexnow https://your-site.com/new-page https://your-site.com/pricing \
  --key a1b2c3d4e5f60718
```

The command prints the key file path and its contents, submits the URLs, and exits non-zero when the endpoint refuses the submission. `--dry-run` shows what would be sent.

## What your own pages should link to

The crawl already knows what each page is about and which links it carries, so the suggestions cost nothing extra:

```ts
import { extractEntities, findProfiles, suggestInternalLinks, weakestPages } from 'seoforge';

suggestInternalLinks(report);
// [{ from: 'https://site/pricing', to: 'https://site/plans', anchor: 'Plans', shared: ['rate', 'weekly'], score: 2 }]

extractEntities(report);
// [{ name: 'Fieldnote Studio', pages: 4, mentions: 9 }, ...]

findProfiles(html);
// [{ url: 'https://github.com/fieldnote-studio', label: 'GitHub' }, ...]

weakestPages(report);
// the pages with the most findings, worst first
```

`findProfiles` reads the links a page already publishes rather than guessing a handle, so the `sameAs` list only ever contains accounts that exist.

## Questions your pages already answer

A heading that is phrased as a question and the paragraph under it are a real answer, and marking them up is what makes a page quotable:

```ts
import { faqFromHtml, faqNode } from 'seoforge';

const items = faqFromHtml(await readFile('faq.html', 'utf8'));
const node = faqNode(items, { url: 'https://harborlane.example/faq' });
```

Headings that are not questions, and questions with no paragraph under them, are skipped. Nothing is invented, and `faqNode` builds the `FAQPage` shape that `validateJsonLd` already knows how to check.

## Site presets

A shop, a blog, a SaaS and a docs site want different robots rules and different graph nodes. `sitePreset` gives you those as a partial config:

```ts
import { buildSeo, sitePreset } from 'seoforge';

const seo = buildSeo({
  site,
  routes,
  ...sitePreset('store', site),
});
```

| Preset | What it sets |
| --- | --- |
| `store` | Keeps `/cart`, `/checkout`, `/account`, `/search` and sorted or filtered listings out of the index; types the organization as `OnlineStore` |
| `blog` | Keeps tag and pagination archives out; monthly changefreq |
| `saas` | Keeps `/app`, `/dashboard`, `/login`, `/signup` and `utm` URLs out; adds a `SoftwareApplication` node |
| `docs` | Allows every crawler, keeps `/search` out, weekly changefreq |

Anything you pass after the spread wins, so a preset that is close but not right is easy to override.

## The audit

`auditSite(url, options)` is what the `audit` command runs. It fetches robots.txt, follows the sitemap (including its children when it is an index), reads llms.txt, then crawls the site breadth first from the seed URL, staying on the same origin and respecting robots.txt.

```ts
import { auditSite, formatAudit } from 'seoforge';

const report = await auditSite('https://example.com', { maxPages: 50, checkExternalLinks: true });

console.log(formatAudit(report));
console.log(report.score.total, report.score.grade); // 74 'C'
```

Options: `maxPages` (25), `concurrency` (4), `maxDepth` (3), `timeoutMs` (15000), `followLinks` (true), `checkExternalLinks` (false), `maxExternalChecks` (10), `respectRobots` (true), `siteFiles` (true), `extraUrls` (pages to audit that nothing links to), and `fetch` if you need to stub or proxy.

The report has `site`, `stats`, `pages`, `siteIssues`, `issues` (both levels merged by code), `score`, and the `robots`, `sitemap` and `llms` findings. `auditToMarkdown(report)` renders the same thing as Markdown for a pull request or a ticket.

### What it checks

| Area | Points | What it looks at |
| --- | --- | --- |
| Crawlability | 20 | HTTP status, redirect chains, HTTPS, broken internal links, robots.txt present and pointing at a sitemap, pages a crawler cannot reach |
| Indexability | 25 | Canonical present, absolute, pointing at the page itself, noindex, `<html lang>`, viewport, sitemap coverage |
| Structured data | 15 | JSON-LD present, valid, no duplicate `@id`, an article type on pages that look like articles |
| Content | 20 | Title present and the right length, description present and the right length, one `<h1>`, thin pages, duplicate titles and descriptions across pages |
| Social | 10 | Open Graph and Twitter card tags complete enough to render a card |
| Answer readiness | 10 | llms.txt present with a title and a summary, robots.txt leaves the answer crawlers alone |

Every issue carries a `code`, the `category`, a `severity`, the pages it was seen on, and a `fix` written as an instruction. Scoring is per page and scaled by how many pages are affected, then capped per category, so one bad page in two hundred does not sink the score and one bad page in three does.

Codes: `HTTP_ERROR`, `REDIRECT_CHAIN`, `SITE_NOT_HTTPS`, `BROKEN_LINKS`, `EXTERNAL_LINK_BROKEN`, `FETCH_FAILED`, `HEADING_MULTIPLE_H1`, `HEADING_SKIP`, `LINK_EMPTY_TEXT`, `NO_MAIN_LANDMARK`, `FORM_INPUT_NO_LABEL`, `ROBOTS_MISSING`, `ROBOTS_NO_SITEMAP`, `ROBOTS_BLOCKS_ALL`, `ROBOTS_BLOCKS_ANSWER_BOTS`, `SITEMAP_MISSING`, `SITEMAP_MISSING_URLS`, `CANONICAL_MISSING`, `CANONICAL_RELATIVE`, `CANONICAL_ELSEWHERE`, `NOINDEX`, `LANG_MISSING`, `VIEWPORT_MISSING`, `HREFLANG_MISSING_SELF`, `HREFLANG_NO_XDEFAULT`, `JSONLD_MISSING`, `JSONLD_INVALID`, `JSONLD_DUPLICATE_ID`, `JSONLD_NO_ARTICLE_TYPE`, `TITLE_MISSING`, `TITLE_TOO_LONG`, `TITLE_TOO_SHORT`, `DUPLICATE_TITLE`, `DESCRIPTION_MISSING`, `DESCRIPTION_TOO_LONG`, `DUPLICATE_DESCRIPTION`, `THIN_CONTENT`, `IMAGE_ALT_MISSING`, `OG_INCOMPLETE`, `TWITTER_CARD_MISSING`, `LLMS_MISSING`, `LLMS_NO_TITLE`, `LLMS_NO_SUMMARY`.

Grades: A from 90, B from 80, C from 70, D from 60, F below that.

Run it against your own site before and after a change. It takes about a second for a few dozen pages, and it is the fastest way to see what a crawler actually gets.

### In a GitHub workflow, in one step

The repository ships a composite action, so a workflow needs one step:

```yaml
- uses: sv1ffff/seoforge@v1
  with:
    url: https://your-site.com
    min-score: 85
    max-pages: 50
```

It installs the CLI, crawls the site, writes `seo-report/report.md` and `seo-report/report.html`, uploads them as an artifact, puts the score and the top findings in the job summary, and fails the job when the score is below `min-score`. The score and grade are also available as step outputs.

### While you work

`lintHtml(html, { url })` runs the same page rules against a string, with no crawl and no network. The Vite plugin calls it in development and prints the findings through the dev server, once per file:

```
seoforge: warning CANONICAL_MISSING: The page has no canonical link.
seoforge: warning DESCRIPTION_MISSING: The page has no meta description.
```

`lint: false` in the plugin options turns it off. In any other framework, call `lintHtml` from a dev-only route or a test.

## Recipes

### A multi-language site

Give every translated page its own route and point the alternates at each other, including the page itself.

```ts
function alternates(paths: Record<string, string>) {
  return Object.fromEntries(['en', 'ar', 'x-default'].map((locale) => [locale, paths[locale] ?? paths.en]));
}

const routes = [
  { url: '/pricing', title: 'Pricing', lastmod: '2026-12-18', alternates: alternates({ en: '/pricing', ar: '/ar/pricing' }) },
  { url: '/ar/pricing', title: 'الأسعار', lastmod: '2026-12-18', alternates: alternates({ en: '/pricing', ar: '/ar/pricing' }) },
];
```

Writing those maps by hand is where sets go wrong, so there is a helper:

```ts
import { hreflangMatrix, localizedRoutes } from 'seoforge';

hreflangMatrix({ locales: ['en', 'ar'], path: '/pricing' });
// { en: '/pricing', ar: '/ar/pricing', 'x-default': '/pricing' }

const routes = localizedRoutes({
  paths: ['/', '/pricing'],
  locales: ['en', 'ar'],
  title: (path, locale) => titles[locale][path],
  lastmod: '2026-12-18',
});
```

`localizedRoutes` builds one route per locale and path, each carrying the full matrix, so the alternates always point at pages that exist in the same list.

The validator fails the build when a page's hreflang set does not include itself, which is the mistake that makes Google drop the whole set. The audit reports it on the live page too, as `HREFLANG_MISSING_SELF`.

### Product pages

One `Product` node per page, with the offer carrying the price, currency and availability. Keep `sku` stable, because it is how a merchant feed matches the page.

```ts
buildSeo({
  site,
  routes: products.map((product) => ({
    url: `/shop/${product.slug}`,
    title: product.name,
    description: product.summary,
    lastmod: product.updatedAt,
    images: product.photos.map((photo) => ({ url: photo.url, title: photo.alt })),
  })),
  page: { url: `/shop/${product.slug}`, title: product.name, type: 'product' },
  graph: [
    product({
      name: product.name,
      url: `${site.url}/shop/${product.slug}`,
      sku: product.sku,
      image: product.photos.map((photo) => photo.url),
      brand: site.name,
      offers: {
        price: product.price,
        priceCurrency: 'USD',
        availability: product.inStock ? 'InStock' : 'OutOfStock',
        url: `${site.url}/shop/${product.slug}`,
      },
    }),
  ],
});
```

### A blog with honest lastmod dates

Read the dates from your content files. A `lastmod` that moves on every deploy teaches crawlers to ignore the field.

```ts
const routes = posts.map((post) => ({
  url: `/blog/${post.slug}`,
  title: post.title,
  description: post.excerpt,
  lastmod: post.updated ?? post.published,
  section: 'Posts',
  content: post.body,
}));
```

### Block AI training without disappearing from answers

```ts
buildSeo({
  site,
  routes,
  robots: {
    ai: 'deny-training',
    rules: [{ userAgent: '*', allow: ['/'], disallow: ['/admin', '/cart', '/api'] }],
  },
});
```

That blocks GPTBot, ClaudeBot, CCBot, Google-Extended and the rest of the training crawlers, while leaving OAI-SearchBot, ChatGPT-User, Claude-User, PerplexityBot, Perplexity-User, DuckAssistBot and the search engines allowed. If you would rather block everything, `ai: 'deny-all'` does that, and `ai: { GPTBot: 'deny', PerplexityBot: 'allow' }` covers the in-between cases.

The audit checks the published file, not the config: `ROBOTS_BLOCKS_ANSWER_BOTS` fires when the live robots.txt blocks the crawlers that fetch pages for answers.

### Audit after deploy

```yaml
# .github/workflows/seo.yml
name: SEO
on:
  workflow_run:
    workflows: [Deploy]
    types: [completed]

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx seoforge audit https://your-site.com --max-pages 50 --min-score 85 --markdown seo-report.md
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: seo-report
          path: seo-report.md
```

`--min-score` makes the job fail below the score you are willing to ship, and the Markdown report is readable without opening a log.

### Hold the config to the rules in a test

`buildSeo` is pure and the checks come back with it, so a test can fail on a broken canonical before the build does:

```ts
import { buildSeo, isClean, formatIssues } from 'seoforge';
import { seo } from './seo.config.mjs';

it('builds without errors', () => {
  const { issues } = buildSeo(seo);
  expect(isClean(issues), formatIssues(issues)).toBe(true);
});
```

The same holds for the live checks: `checkPage(url)` and `auditSite(url)` are plain functions, so a test can point them at a preview URL with its own `fetch`.

## What AEO and GEO actually do

Worth being blunt, because this corner of the field is full of claims that do not survive contact with a search console.

- **Schema markup is not a ranking factor.** It never has been. What it does is make a page eligible for rich results, and it helps machines understand which entity is which. A Product node with a correct price and availability can show a price in results. An FAQ node no longer gets a rich result on most sites, but it still clarifies the page. Do it for eligibility and clarity, not for rank.
- **llms.txt has no proven ranking effect.** It is a proposed convention with no committed support from major crawlers as of this release. Publishing one costs almost nothing, and it is genuinely useful to anyone reading your site as a document, but do not expect it to move traffic on its own.
- **robots.txt rules for AI crawlers are about consent, not ranking.** Blocking `GPTBot` does not improve your positions in Google. It decides whether your pages can be used as training data or fetched when someone asks an assistant a question. Blocking the `user` and `search` crawlers usually just removes you from answers without protecting anything.
- **The wins that actually hold up:** absolute canonical URLs on every page, one URL per piece of content with redirects for the rest, self-referencing hreflang sets, real `lastmod` dates, and pages whose first paragraph answers the question in the title. Pages that are easy to quote, with clear headings and a stated fact in plain language, get cited by assistants because they are easy to lift from, not because of a meta tag.
- **Fast pages and real content still beat everything on this list.** No amount of structured data rescues a page nobody wants to read.

## Open Graph images

Every page needs a card, and drawing one by hand per page does not scale. `ogImagePng` draws a 1200 by 630 card from the title, the description, the site name and the domain:

```ts
import { writeFile } from 'node:fs/promises';
import { ogImagePng, ogImageTags } from 'seoforge';

const png = await ogImagePng({
  title: 'Ship a site that search engines and assistants can read',
  description: 'Sitemaps, robots, llms.txt and JSON-LD from one typed config.',
  site: 'Harbor Lane Coffee',
  domain: 'harborlane.example',
});

await writeFile('public/og/home.png', png);
```

The headline shrinks until it fits three lines and is cut with an ellipsis when it still does not. `theme: 'light'` switches the palette, `accent` sets the rule colour, and `width` and `height` are there when a site needs a different size.

There is no font file and no image library: the type is a stroke font built into the package, and the PNG is encoded with the platform's own deflate stream, so this runs in Node, in a worker and in a browser. `ogImageRaster` returns the pixels if you want to encode them yourself, `wrapText` previews the line breaks, and `ogImageTags(url, { alt })` writes the meta tags that point a page at its card:

```ts
head.tags.push(...ogImageTags('https://harborlane.example/og/home.png', { alt: 'Harbor Lane Coffee' }));
```

## Design notes

- **No runtime dependencies.** Nothing to audit, nothing to break on a major bump. The crawler uses `fetch`, the parsers are regular expressions over the HTML a server sends, and the CLI reads its arguments from `node:util`.
- **Core stays platform-agnostic.** `seoforge` has no Node imports. `seoforge/node`, `seoforge/next`, `seoforge/vite`, `seoforge/astro` and `seoforge/nuxt` are the only entries that touch the filesystem or framework types, and `vite` is an optional peer dependency.
- **Everything is absolute.** Canonicals, `loc` values, hreflang and images are resolved against `site.url` before they are written, because relative ones are the most common cause of a silently ignored tag.
- **Output is deterministic.** Same input, same bytes, which makes snapshot tests useful instead of annoying.
- **Merging is explicit.** `jsonLdGraph` merges by `@id`. The validator complains when you build a graph by hand and repeat an id, because that is where two descriptions of the same entity start fighting.
- **Checks never throw.** You get issues back and decide what is fatal. `buildSeo` does not police your content.
- **The audit reads what a crawler reads.** No headless browser, no JavaScript execution. If your content only appears after hydration, the audit will tell you it is thin, which is what a crawler sees too.

## Development

```bash
npm install
npm test          # vitest, includes snapshots of every generated file
npm run typecheck
npm run build     # tsup, ESM + CJS + types
npm run demo      # builds examples/demo into examples/demo/out
```

Development needs Node 22.12 or newer, because the test and build tools do. The published package itself runs on Node 18.17 and up.

Tests cover every statement, branch, function and line in `src`, with no exclusions and no ignore comments. The page checks run against a real local HTTP server and the crawler against a stubbed `fetch`, so redirects, robots rules, sitemap indexes and broken links are exercised rather than assumed.

Releases use changesets: `npm run changeset`, then `npm run version` on the release branch.

## License

MIT
