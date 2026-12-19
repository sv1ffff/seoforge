# seoforge

Sitemaps, robots.txt, llms.txt, JSON-LD and head tags from one typed config.

Every site ends up needing the same handful of files, and they are usually hand-written per project, then left to drift: a sitemap that still lists a deleted page, a canonical that lost its domain, hreflang tags pointing at each other in a loop. `seoforge` takes one description of your site and emits all of it, consistently, with checks that catch the mistakes that quietly cost traffic.

It also checks live pages: `npx seoforge check https://example.com/pricing` fetches a URL and reports the canonical, hreflang, JSON-LD, robots and llms.txt problems it finds.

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

### The CLI

```bash
npx seoforge build --config seo.config.ts --out public
npx seoforge check https://example.com/pricing
```

`build` reads a config file (default export, `seoConfig`, `config` or `seo`, or a function returning one), writes every artifact, prints the issues and exits 1 if any of them is an error. When the checks find an error it writes nothing, so a broken canonical cannot reach the next deploy; `--force` overrides that. Flags: `--config`, `--out`, `--json`, `--quiet`, `--force`.

`check` fetches a live page and reports what is wrong with it, using the same validators as the build:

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

`--json` prints the whole report as JSON. Exit codes: 0 clean, 1 issues at error level, 2 the command could not run.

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

### feed.xml

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Harbor Lane Coffee</title>
    <link>https://harborlane.example</link>
    <description>Small-batch coffee roasted in Portsmouth, New Hampshire.</description>
    <language>en-US</language>
    <lastBuildDate>Thu, 17 Dec 2026 09:30:00 GMT</lastBuildDate>
    <atom:link href="https://harborlane.example/feed.xml" rel="self" type="application/rss+xml" />
    <item>
      <title>Shop coffee</title>
      <link>https://harborlane.example/shop</link>
      <guid isPermaLink="true">https://harborlane.example/shop</guid>
      <description>Single origin bags, blends and subscriptions.</description>
      <pubDate>Thu, 17 Dec 2026 09:30:00 GMT</pubDate>
    </item>
  </channel>
</rss>
```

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

### feed.xml

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Harbor Lane Coffee</title>
    <link>https://harborlane.example</link>
    <description>Small-batch coffee roasted in Portsmouth, New Hampshire.</description>
    <language>en-US</language>
    <lastBuildDate>Thu, 17 Dec 2026 09:30:00 GMT</lastBuildDate>
    <atom:link href="https://harborlane.example/feed.xml" rel="self" type="application/rss+xml" />
    <item>
      <title>Shop coffee</title>
      <link>https://harborlane.example/shop</link>
      <guid isPermaLink="true">https://harborlane.example/shop</guid>
      <description>Single origin bags, blends and subscriptions.</description>
      <pubDate>Thu, 17 Dec 2026 09:30:00 GMT</pubDate>
    </item>
  </channel>
</rss>
```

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

## Other frameworks

`buildSeo` is a pure function, so anything with a build step can call it. These are the four patterns people ask about most.

**Astro.** Generate the files in `astro:build:done`, which gives you the output directory.

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import { generateSeo } from 'seoforge/node';
import { seoConfig } from './src/seo.mjs';

export default defineConfig({
  integrations: [
    {
      name: 'seoforge',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          await generateSeo({ ...seoConfig, outDir: new URL('.', dir).pathname });
        },
      },
    },
  ],
});
```

**Remix.** Add the files to `public/` in a build script, and return the head tags from a `meta` export.

```ts
// app/root.tsx
import type { MetaFunction } from '@remix-run/node';
import { buildHead } from 'seoforge';
import { seoConfig } from '~/seo';

export const meta: MetaFunction = ({ location }) => {
  const head = buildHead({ site: seoConfig.site, page: { url: location.pathname, title: seoConfig.site.name } });
  return [
    { title: head.title },
    ...head.tags
      .filter((tag) => tag.tag === 'meta' && tag.content)
      .map((tag) => (tag.name ? { name: tag.name, content: tag.content! } : { property: tag.property!, content: tag.content! })),
  ];
};
```

```json
{ "scripts": { "build": "remix build && node scripts/seo.mjs" } }
```

**Nuxt.** Write the files in a Nitro `prerender:done` hook, and use the same config for `useSeoMeta`.

```ts
// nuxt.config.ts
import { generateSeo } from 'seoforge/node';
import { seoConfig } from './seo.config';

export default defineNuxtConfig({
  hooks: {
    'nitro:build:public-assets': async (nitro) => {
      await generateSeo({ ...seoConfig, outDir: nitro.options.output.publicDir });
    },
  },
});
```

**SvelteKit.** Write the files from `prerender` output, or serve them as routes if you are on an adapter that cannot write static files.

```ts
// src/routes/sitemap.xml/+server.ts
import { sitemapHandler } from 'seoforge/next';
import { seoConfig } from '$lib/seo';

export const GET = sitemapHandler(seoConfig);
```

The handler returns a standard `Response`, which SvelteKit accepts unchanged. The same works for `robots.txt` and `llms.txt`.

## Recipes

### A multi-language site

Give every translated page its own route and point the alternates at each other, including the page itself.

```ts
const locales = ['en', 'ar', 'x-default'];

function alternates(paths: Record<string, string>) {
  return Object.fromEntries(locales.map((locale) => [locale, paths[locale] ?? paths.en]));
}

const routes = [
  { url: '/pricing', title: 'Pricing', lastmod: '2026-12-18', alternates: alternates({ en: '/pricing', ar: '/ar/pricing' }) },
  { url: '/ar/pricing', title: 'الأسعار', lastmod: '2026-12-18', alternates: alternates({ en: '/pricing', ar: '/ar/pricing' }) },
];
```

The validator fails the build when a page's hreflang set does not include itself, which is the mistake that makes Google drop the whole set.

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
