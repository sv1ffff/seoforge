# seoforge

Sitemaps, robots.txt, llms.txt, JSON-LD and head tags from one typed config.

Every site ends up needing the same handful of files, and they are usually hand-written per project, then left to drift: a sitemap that still lists a deleted page, a canonical that lost its domain, hreflang tags pointing at each other in a loop. `seoforge` takes one description of your site and emits all of it, consistently, with checks that catch the mistakes that quietly cost traffic.

Zero runtime dependencies. No config file to learn. Everything is a plain function that returns strings.

## Install

```bash
npm install seoforge
```

Node 18.17 or newer. Works with ESM and CommonJS. The core entry has no Node imports, so it also runs in edge functions and the browser.

## Quickstart

```ts
import { buildSeo } from 'seoforge';

const seo = buildSeo({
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
});

seo.files; // { 'sitemap.xml': '...', 'robots.txt': '...', 'llms.txt': '...', 'llms-full.txt': '...' }
seo.head.html; // <title>, canonical, hreflang, Open Graph, Twitter, robots meta
seo.jsonLd; // JSON-LD graph, serialized
seo.issues; // [{ code: 'MISSING_LASTMOD', severity: 'warning', ... }]
```

`seo.files` is everything a static site needs. Write it out and you are done.

### Plain Node

```ts
// scripts/seo.mjs
import { generateSeo } from 'seoforge/node';
import { site, routes } from './site-config.mjs';

const { artifacts, written } = await generateSeo({
  site,
  routes,
  outDir: 'public',
  log: true,
});

if (artifacts.issues.some((issue) => issue.severity === 'error')) {
  throw new Error('SEO artifacts have errors, see the log above');
}
```

```json
{ "scripts": { "build": "vite build && node scripts/seo.mjs" } }
```

### Next.js App Router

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
// app/llms.txt/route.ts
import { llmsTxtHandler } from 'seoforge/next';
import { seoConfig } from '@/lib/seo';

export const GET = llmsTxtHandler(seoConfig);
```

For a sitemap you want to control byte for byte, export a route handler instead of using `app/sitemap.ts`:

```ts
// app/sitemap.xml/route.ts
import { sitemapHandler } from 'seoforge/next';
import { seoConfig } from '@/lib/seo';

export const GET = sitemapHandler(seoConfig);
```

Handlers are built once per config object and reused, so a hot route does not rebuild the sitemap on every request.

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

The plugin writes the files into `build.outDir` after the bundle finishes, and serves the same content from the dev server so `/robots.txt` exists while you work.

`seoforge/vite` types reference `vite`, which is an optional peer dependency. Projects that never import that entry do not need it installed.

### Anywhere else

`buildSeo` is pure. In an edge function, a Cloudflare Worker, a CLI or a test, call it and return the strings.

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
- An explicit map: `{ GPTBot: 'deny', PerplexityBot: 'allow' }`.

`AI_CRAWLERS` is the list behind those presets, each entry tagged `training`, `search` or `user`. `aiCrawlerGroups(policy)` gives you the groups directly if you want to assemble your own file.

### llms.txt

`buildLlmsTxt({ site, routes, llms })` and `buildLlmsFullTxt(...)`. Pages without a title are skipped unless you set `llms.includeUntitled`. Sections come from `route.section`, in the order they first appear.

### JSON-LD

Builders return plain objects, so you can spread them, store them, or assert on them in tests:

```ts
import { organization, article, product, offer, faqPage, breadcrumbList, localBusiness, webSite } from 'seoforge';
```

`jsonLdGraph([...nodes])` wraps them in one `@context` and merges nodes that share an `@id`. `serializeJsonLd(value)` escapes `<` so a string in your data can never close the script tag. `jsonLdScriptTag(value)` gives you the full tag.

Every builder takes typed input: `Organization`, `WebSite`, `BreadcrumbList`, `Article` (plus `BlogPosting`, `NewsArticle`, `TechArticle`), `Product` with `Offer` and `AggregateRating`, `FAQPage`, and `LocalBusiness` with opening hours. Relative image and logo paths are resolved against the node's own URL.

### Head tags

`buildHead({ site, page })` returns `tags` (an array of tag descriptors), `html` (the rendered block), `canonical`, `alternates`, `robots` and `title`. The robots tag always includes `max-snippet:-1, max-image-preview:large, max-video-preview:-1` unless you override them.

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

## What AEO and GEO actually do

Worth being blunt, because this corner of the field is full of claims that do not survive contact with a search console.

- **Schema markup is not a ranking factor.** It never has been. What it does is make a page eligible for rich results, and it helps machines understand which entity is which. A Product node with a correct price and availability can show a price in results. An FAQ node no longer gets a rich result on most sites, but it still clarifies the page. Do it for eligibility and clarity, not for rank.
- **llms.txt has no proven ranking effect.** It is a proposed convention with no committed support from major crawlers as of this release. Publishing one costs almost nothing, and it is genuinely useful to anyone reading your site as a document, but do not expect it to move traffic on its own.
- **robots.txt rules for AI crawlers are about consent, not ranking.** Blocking `GPTBot` does not improve your positions in Google. It decides whether your pages can be used as training data or fetched when someone asks an assistant a question. Blocking the `user` and `search` crawlers usually just removes you from answers without protecting anything.
- **The wins that actually hold up:** absolute canonical URLs on every page, one URL per piece of content with redirects for the rest, self-referencing hreflang sets, real `lastmod` dates, and pages whose first paragraph answers the question in the title. Pages that are easy to quote, with clear headings and a stated fact in plain language, get cited by assistants because they are easy to lift from, not because of a meta tag.
- **Fast pages and real content still beat everything on this list.** No amount of structured data rescues a page nobody wants to read.

## Design notes

- **No runtime dependencies.** Nothing to audit, nothing to break on a major bump.
- **Core stays platform-agnostic.** `seoforge` has no Node imports. `seoforge/node`, `seoforge/next` and `seoforge/vite` are the only entries that touch the filesystem or framework types, and `vite` is an optional peer dependency.
- **Everything is absolute.** Canonicals, `loc` values, hreflang and images are resolved against `site.url` before they are written, because relative ones are the most common cause of a silently ignored tag.
- **Output is deterministic.** Same input, same bytes, which makes snapshot tests useful instead of annoying.
- **Merging is explicit.** `jsonLdGraph` merges by `@id`. The validator complains when you build a graph by hand and repeat an id, because that is where two descriptions of the same entity start fighting.
- **Checks never throw.** You get issues back and decide what is fatal. `buildSeo` does not police your content.

## Development

```bash
npm install
npm test          # vitest, includes snapshots of every generated file
npm run typecheck
npm run build     # tsup, ESM + CJS + types
```

Development needs Node 22.12 or newer, because the test and build tools do. The published package itself runs on Node 18.17 and up.

Releases use changesets: `npm run changeset`, then `npm run version` on the release branch.

## License

MIT
