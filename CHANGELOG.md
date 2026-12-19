# seoforge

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
