# seoforge

## 0.4.0

- **IndexNow.** `submitIndexNow()` tells Bing, Yandex, Seznam and Naver about the pages that changed, so a deploy is picked up in minutes. `indexNowKeyFile()` gives the file to host at the root of the site, and `seoforge indexnow <url...> --key <key>` does it from a shell, with `--dry-run` for CI.
- **Deploy comparison.** `compareAudits(before, after)` says what the score did, what was fixed, what is new and what got worse. `audit --baseline`, `--save-baseline` and `--fail-on-regression` make it a gate, and `--badge <file>` writes a shields-style SVG with the score and grade.
- **Scheduled monitoring.** The GitHub Action takes `baseline`, `save-baseline` and `fail-on-regression`, so a nightly run fails when the site gets worse and puts the delta and the new findings in the job summary.
- **Internal link suggestions.** `suggestInternalLinks()` names the pages on your own site that should link to each other and do not yet, with the words they share and the anchor text to use. `weakestPages()` ranks the pages that need work first.
- **Entities and profiles.** `extractEntities()` collects the names a site keeps returning to from its titles and headings. `findProfiles()` reads the profile links a page already publishes, so a `sameAs` list only contains accounts that exist.
- **Questions from real content.** `faqFromHtml()` turns headings that are questions, and the paragraph under each one, into FAQ entries, and `faqNode()` builds the `FAQPage` node. Nothing is invented.
- **Headings, landmarks and labels.** The audit now reads every heading level, the `main` landmark, links with no readable text and inputs with no label, and reports `HEADING_MULTIPLE_H1`, `HEADING_SKIP`, `LINK_EMPTY_TEXT`, `NO_MAIN_LANDMARK` and `FORM_INPUT_NO_LABEL`.
- **Smaller installs.** The published package no longer ships source maps: 309 KB instead of 865 KB. The release workflow now pushes the tags changesets creates, and the tags for 0.1.1, 0.2.0 and 0.3.0 exist at the commits npm recorded.
- **Tests.** 699 tests, 100% statement, branch, function and line coverage across `src`, with no coverage exclusions or ignore comments.

## 0.3.0

- **Open Graph images.** `ogImagePng({ title, description, site, domain })` draws a 1200 by 630 card and encodes it as a PNG, with no font file and no image library: the type is a stroke font built into the package and the compression is the platform's own deflate stream. The headline shrinks to fit three lines. `ogImageRaster` returns the pixels, `wrapText` previews the line breaks and `ogImageTags` writes the meta tags. Works in Node, workers and browsers.
- **JSON-LD validation.** `validateJsonLd(graph)` checks the required and recommended properties for 25 schema.org types, plus dates, absolute URLs and prices. `buildSeo({ jsonLdChecks: true })` folds the findings into `artifacts.issues`.
- **Per-crawler AI rules.** `robots.ai` now takes a rule per crawler or per vendor, with its own allow and disallow paths and a crawl delay. A vendor name expands to every crawler it runs. `aiPolicySummary` turns the same policy into a list, and `llms: { crawlerPolicy: true }` writes it into `llms.txt` and `llms-full.txt`.
- **Hreflang matrices.** `hreflangMatrix()` builds the complete alternate set for a path, including `x-default`, and `localizedRoutes()` builds one route per locale and path so the alternates always point at pages that exist.
- **Site presets.** `sitePreset('store' | 'blog' | 'saas' | 'docs', site)` gives a site the robots rules, sitemap defaults and graph nodes its kind usually wants.
- **HTML report.** `auditToHtml(report)` and `audit --html <file>` render the audit as one self-contained file, next to the Markdown report.
- **Warnings while you work.** `lintHtml(html, { url })` runs the audit's page rules against a string, and the Vite plugin prints the findings in the dev server once per file.
- **A GitHub Action.** `uses: sv1ffff/seoforge@v1` with `url` and `min-score` audits a deployed site, writes both reports, puts the score in the job summary and fails the job on a regression.
- **Tests.** 635 tests, 100% statement, branch, function and line coverage across `src`, with no coverage exclusions or ignore comments.

## 0.2.0

- **Audit.** `npx seoforge audit https://example.com` crawls a site and scores it out of 100 across crawlability, indexability, structured data, content, social and answer readiness. Every finding carries the pages it was seen on and a fix written as an instruction. `auditSite(url, options)` returns the same report from code, `formatAudit` renders it for a terminal and `auditToMarkdown` for a pull request. `--min-score` makes it a CI gate.
- **The audit reads what a crawler reads.** robots.txt is parsed and respected, the sitemap is followed including the children of a sitemap index, llms.txt is checked, redirects are counted, and external links can be checked on request. No headless browser, no runtime dependencies.
- **`init`.** `npx seoforge init --url https://example.com` writes a starter `seo.config.mjs` with the site name, description and page list read from the live page.
- **More frameworks.** `seoforge/astro` exports an integration that writes the files in `astro:build:done`, and `seoforge/nuxt` exports a module that hooks `nitro:build:public-assets`. `seoforge/http` exports `createSeoHandlers` for SvelteKit, Astro endpoints, Remix resource routes, Workers, Deno and Bun, plus `artifactsFor` and `buildResponse` for anything else.
- **Head tags where they were missing.** The Vite plugin now injects the generated head tags and JSON-LD into `index.html` when the config has a `page`, replacing an existing title or canonical instead of duplicating it. `injectHead(html, head, jsonLd?)` does the same thing by hand for any template.
- **`check` follows sitemap indexes.** A site that publishes an index no longer reports its pages as missing from the sitemap.
- **Demo.** `examples/demo` is a three-page site built by one config file and one script, runnable with `npm run demo`.
- **Docs.** The README now opens with a sixty-second path, documents the audit rule by rule, and has framework guides for Next, Vite, Astro, Nuxt, SvelteKit and Remix.
- **Tests.** 513 tests, 100% statement, branch, function and line coverage across `src`, with no coverage exclusions or ignore comments.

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
