# seoforge

## 0.1.1

- **CLI.** `npx seoforge build --config seo.config.ts --out public` writes every artifact and exits non-zero when the checks find an error. `npx seoforge check <url>` fetches a live page and reports canonical, hreflang, JSON-LD, robots and llms.txt problems with the same validators the build uses. Both support `--json`. No extra dependencies, `node:util` handles the arguments.
- **More JSON-LD builders.** `softwareApplication`, `itemList`, `event` and `videoObject`, in the same typed style as the rest. `organization` already covered `logo` and `sameAs`.
- **Feeds.** `buildRssFeed` and `buildAtomFeed` build a feed from the same route list, newest first, with `itemsFromRoutes` if you want to reshape the list first.
- **Docs.** Framework notes for Astro, Remix, Nuxt and SvelteKit, plus recipes for multi-language sites, product pages, blogs with real `lastmod` dates, and blocking AI training while keeping search crawlers.
- **Fixes found while testing.** A non-absolute `site.url` is now a validation finding instead of a crash, `checkPageSnapshot` tolerates a page URL it cannot parse, and `--json` output is pure JSON on stdout.
- **Tests.** 377 tests, 100% statement, branch, function and line coverage across `src`, with no coverage exclusions or ignore comments.

## 0.1.0

First release.

- `buildSeo(options)` returns the sitemap, robots.txt, llms.txt, llms-full.txt, a JSON-LD graph and head tags in one call.
- Sitemap generation with `lastmod`, `changefreq`, `priority`, hreflang alternates, image entries, XML escaping and automatic splitting into an index past 50,000 URLs.
- robots.txt with grouped rules and presets for AI crawlers: `allow-all`, `deny-training`, `deny-all`, or an explicit per-crawler map.
- llms.txt and llms-full.txt generation from a site description and page list.
- JSON-LD builders for Organization, WebSite, BreadcrumbList, Article, Product, Offer, FAQPage and LocalBusiness, plus `jsonLdGraph` to combine them under one `@context`.
- Head tag generation: canonical, hreflang, Open Graph, Twitter card, robots meta with snippet limits.
- `validateSeo` catches relative canonicals, missing `lastmod`, hreflang sets without a self-reference, duplicate `@id`s and sitemaps over the URL limit.
- Adapters for plain Node, the Next.js App Router and Vite.
- Zero runtime dependencies, ESM and CommonJS builds, TypeScript types.
