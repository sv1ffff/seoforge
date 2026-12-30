# seoforge

## 0.7.1

### Patch Changes

- 4d394b5: - **A dev server is not a broken site.** Auditing a Next.js site on `http://localhost:3000` scored it 51, because the audit compared the origin it crawled with the origin in the canonical: the dev server's canonicals name the production domain, which is the right answer there, and the tool counted it as a fault. On a local origin (`localhost`, `127.0.0.1`, `::1`, a private or link-local address, a `.local`, `.test`, `.invalid` or `.example` name) the canonical, hreflang, JSON-LD and sitemap checks now compare the path and the query instead of the whole URL, and the missing certificate is not scored. On a public site served over plain HTTP the same path comparison covers the scheme, and `SITE_NOT_HTTPS` still fires. Nothing is relaxed on a production origin: a canonical that points somewhere else, an hreflang set that skips the page and a sitemap that leaves pages out are still findings there. `report.notes` carries one line saying what was relaxed and why, and the text, Markdown and HTML reports print it.
  - **`describeOrigin`, `isLocalHost` and `comparableUrl`.** The rule the audit applies is exported, so a plugin or a CI check can judge a URL the same way the audit does. `evaluatePage(page, origin)` and `evaluateSite(pages, context)` take the same profile; both default to the strict production reading.
  - **`SiteInfo` in the catalogue.** `npx seoforge explain SiteInfo` prints every field of the site config and what it drives, so the object behind every canonical, `loc` and card can be looked up from the CLI instead of the README. `explainType`, `formatType` and `listTypes` give the same text in code, and `explain --list` names the types under the rules.
  - **`llms-full.txt` documents every rule.** The generated file now ends with every code the package can report, from the same catalogue `seoforge explain` reads, so a code in an audit report can be looked up without leaving the file. That includes the build-side rules the audit never reports, `OG_IMAGE_MISSING` among them.
  - **README.** The Next.js section says what type-checks the config and how to run that check on its own. Open Graph images gained a per-request card route and the `images` entry that fills `og:image`, `og:image:alt` and `twitter:image` from one place. "Anywhere else" gained a complete `createSeoHandlers` integration for a runtime that turns a `Request` into a `Response`. The audit section explains how a development origin is judged.
  - **Tests.** 893 tests, 100% statement, branch, function and line coverage across `src`. The dev-server case is covered end to end: a site crawled on `localhost` whose canonicals, hreflang entries and sitemap name the production domain, the same site audited on its production origin, and a public site on plain HTTP. A `--fail-on-errors` run with nothing at error level now has its own test, which closes the last uncovered branch in the CLI.

## 0.7.0

### Minor Changes

- e313419: The audit now flags a page that sits in the sitemap while the page itself asks
  crawlers to drop it, and `seoforge audit --fail-on-errors` exits 1 on any
  error-level finding, so a CI job can gate on the audit without keeping a
  baseline file.

## 0.6.2

- **The release scripts have types.** `scripts/release-notes.mjs` now ships a declaration file, so the test that imports it typechecks. 0.6.1 could not publish because of it: `tsc` failed on the import, and both CI and the release run stop there.
- **Tests.** 868 tests, 100% statement, branch, function and line coverage across `src`.

## 0.6.1

- **Every published version gets a GitHub release.** The release workflow now creates a release for each version changesets publishes, using the tag that already exists and the matching section of this changelog as the body. An existing release is updated rather than failing, so a re-run is safe.
- **A backfill for the versions that came before.** A new `Releases` workflow, run from the Actions tab, walks every tag and creates a release for each one that does not have one yet. It is safe to run more than once.
- **The changelog cannot fall behind the version again.** A test fails if `CHANGELOG.md` has no section for the version in `package.json`, if the newest heading is not that version, or if any version heading has an empty body. A version bump without its entry now breaks CI before it can ship.
- **Coverage is enforced, not just reported.** `vitest` now fails when statements, branches, functions or lines drop below 100%. The release and build scripts are excluded from the report because they never ship, and are tested through their exports and by running them.
- **Tests.** 868 tests, 100% statement, branch, function and line coverage across `src`.

## 0.6.0

- **Setup prompts for AI coding tools.** Five prompts you paste into Codex, Claude, Gemini or Antigravity, opencode, or any other tool, each one telling it to read the README first, install the package, run `seoforge init --url`, detect the framework the project actually uses and wire the matching adapter, confirm the build emits the sitemap, robots.txt, llms.txt and head tags with a canonical on every page, audit the preview and fix every error, then show the diff and the score before and after. They are written per tool rather than duplicated: Codex is told to work in the repo and run commands itself, Claude to explore first and finish in one session, Gemini and Antigravity to check the built pages in a browser, opencode to keep the change reviewable. The prompts are in the README and in `docs/ai-prompts.md`, and a test compares the two blocks so they cannot drift.
- **Internal link suggestions skip noindex pages.** `suggestInternalLinks` no longer suggests a noindex page as a target, and no longer produces suggestions from one. Pages around it keep theirs.
- **Tests.** 858 tests, 100% statement, branch, function and line coverage across `src`. The prompt tests check that both copies are identical, that every prompt carries all five steps, the adapter names and the no-invention rule, and that each one fits in a single paste.

## 0.5.3

- **A deliberate noindex page is not a problem page.** A page marked noindex was reported three times over: as missing from the sitemap (which is exactly what a noindex page should be), as thin content, and as an indexability problem that pulled the category score down. The audit now reports it once, as information, and leaves it out of the sitemap, duplicate-title, duplicate-description and content checks. A crawl error on such a page is still reported.
- **Tests.** 849 tests, 100% statement, branch, function and line coverage across `src`. A crawl test serves a site with a short noindex orders page that is absent from the sitemap and holds the sitemap finding, the thin-content finding and the indexability deduction to zero, while the page still appears as `NOINDEX` with severity info.

## 0.5.2

- **A profile page is not an undescribed page.** `JSONLD_NO_ARTICLE_TYPE` only accepted eight types, so a portfolio or profile page that correctly carried `ProfilePage` and `Person`, a category page with `CollectionPage` and `ItemList`, or a page with a plain `WebPage` node was still told to add an Article. The rule now reads the graph as a whole: it accepts `WebPage` and its family (`AboutPage`, `ContactPage`, `CollectionPage`, `ProfilePage`, `ItemPage`, `SearchResultsPage`, `CheckoutPage`), the content types (`Article` and its subtypes, `Product`, `FAQPage`, `HowTo`, `Event`, `Recipe`, `Course`, `Book`, `VideoObject`, `SoftwareApplication` and the app subtypes, `ItemList`, `Person`, `Review`, `Report`), any type whose name ends in `Page`, and any node whose `url`, `@id` or `mainEntityOfPage` is the page itself. A graph that only describes the site, such as Organization and BreadcrumbList on a blog post, is still flagged.
- **Tests.** 842 tests, 100% statement, branch, function and line coverage across `src`. The rule is covered for 26 accepted types, an unknown page type, a node pointing at the page, a graph-only description, and the site-only case that should still be reported.

## 0.5.1

- **A redirected root is one page, not two.** The crawl used to record a page at the URL it was linked from, so a site whose root redirects (`/` to `/ar`, common on multilingual and RTL sites) got the same document recorded twice. That invented a `DUPLICATE_TITLE` and a `DUPLICATE_DESCRIPTION` for the site's own home page, and a `SITEMAP_MISSING_URLS` finding for a URL that was in the sitemap. Page identity is now the URL the page ended up at: a document reached twice is recorded once, and the duplicate, sitemap and internal-link checks all compare against that final URL.
- **Tests.** 832 tests, 100% statement, branch, function and line coverage across `src`. A crawl test serves a site whose root 302s to a language path and holds the three findings above to zero, while still reporting a page that is genuinely missing from the sitemap.

## 0.5.0

- **Search Console.** `createSearchConsoleClient({ clientId, clientSecret, refreshToken })` reads your own Search Console property: `query()` for the Search Analytics rows, `inspect()` for what Google knows about one URL, and `listSitemaps()`/`submitSitemap()`. `findOpportunities(rows)` names the queries sitting just off page one and the ones ranking well that nobody clicks. `npx seoforge gsc --property https://example.com/` prints the same thing in a terminal. No credentials ship with the package: you create the OAuth client in your own Google Cloud project and keep the refresh token in an environment variable.
- **Migration.** `npx seoforge migrate` reads a `next-sitemap` or `next-seo` config, writes `seo.config.mjs`, and prints what carried over and what needs a decision. `--print`, `--out` and `--force` cover the rest. From code: `migrateConfig`, `migrateFromNextSitemap`, `migrateFromNextSeo`, `renderMigratedConfig`, `migrationNotes`.
- **Explain a rule.** `npx seoforge explain CANONICAL_MISSING` says what a rule means, why it costs you and how to fix it, with `--list` for every code and `--json` for the entry as data. The same text is in `explainRule(code)` and `listRules()`.
- **A dev monitor.** The Vite plugin now keeps every page it checks and serves the result at `/__seoforge` (JSON) and `/__seoforge/ui` (a page listing each path with its score, grade and broken rules). Each page is also logged once as it is served: `seoforge: /about has 3 issues (score 68, grade D)`. `pageReport`, `monitorReport` and `renderMonitorHtml` give you the same report in any other framework.
- **Product feeds.** `buildProductFeed({ site, items })` writes the Google Merchant XML feed: prices with their currency, availability in Google's spelling, GTIN, brand, condition, shipping, sale price. `formatPrice` and `currencyFromLocale` cover the two fields people get wrong most often.
- **Plugins.** `definePlugin({ name, rules })` adds your own audit rules, with a category and a severity so they are scored like the built-in ones. Pass them as `auditSite(url, { plugins })` or `lintHtml(html, { plugins })`. A rule with no code or no fix text throws before it runs.
- **A clearer error for a bad `robots.ai` value.** `robots.ai: 'allow'` used to fail inside the preset lookup with `Cannot read properties of undefined (reading 'includes')`. It now throws a message naming the accepted values: `allow-all`, `deny-training`, `deny-all`, or an object of per-crawler rules.
- **A live demo.** <https://seoforge.saiff.cyou> runs this package's audit in the browser, and its own robots.txt, sitemap, llms.txt and Open Graph image are generated by seoforge. The source is in `examples/showcase`, with a Pages Function, the generators and a rebuild README.
- **Tests.** 828 tests, 100% statement, branch, function and line coverage across `src`, with no coverage exclusions or ignore comments.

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
