export interface RuleDoc {
  code: string;
  /** Where the check runs. */
  source: 'audit' | 'build' | 'jsonld';
  /** What the check saw, in one line. */
  what: string;
  /** Why it costs the site something. */
  why: string;
  /** What to change. */
  fix: string;
}

const DOCS: RuleDoc[] = [
  { code: 'HTTP_ERROR', source: 'audit', what: 'The page answered with a 4xx or 5xx status.', why: 'A crawler drops the URL, and any link pointing at it loses the traffic it was meant to pass on.', fix: 'Restore the page, or redirect the URL to the closest page that still exists with a 301.' },
  { code: 'REDIRECT_CHAIN', source: 'audit', what: 'The page went through more than one redirect before it loaded.', why: 'Every hop is a request, and long chains leak the signal the link was passing.', fix: 'Point links at the final URL, and make each old URL redirect straight to it in one hop.' },
  { code: 'SITE_NOT_HTTPS', source: 'audit', what: 'The site answers over plain HTTP.', why: 'Browsers mark the page as not secure, and visitors leave.', fix: 'Serve over HTTPS and redirect http to https with a 301.' },
  { code: 'BROKEN_LINKS', source: 'audit', what: 'Internal links answer with an error.', why: 'A dead link wastes a crawl slot and tells a reader the site is not maintained.', fix: 'Fix the href, or redirect the old URL to the page that replaced it.' },
  { code: 'EXTERNAL_LINK_BROKEN', source: 'audit', what: 'Links to other sites answer with an error.', why: 'Outbound links that 404 cost trust with readers and with crawlers.', fix: 'Update the URL to the current one, or remove the link.' },
  { code: 'FETCH_FAILED', source: 'audit', what: 'The page could not be fetched at all.', why: 'A URL that does not answer is a URL no crawler can index.', fix: 'Check the URL resolves, the host is up and the certificate is valid.' },
  { code: 'ROBOTS_MISSING', source: 'audit', what: 'There is no robots.txt.', why: 'Crawlers look for it first; without one you cannot point them at the sitemap or keep a path out.', fix: 'Publish robots.txt at the root, with an Allow rule and a Sitemap line.' },
  { code: 'ROBOTS_NO_SITEMAP', source: 'audit', what: 'robots.txt does not point at a sitemap.', why: 'The Sitemap line is how a crawler finds every URL in one request.', fix: 'Add `Sitemap: https://yoursite.com/sitemap.xml` to robots.txt.' },
  { code: 'ROBOTS_BLOCKS_ALL', source: 'audit', what: 'robots.txt disallows everything.', why: 'Nothing on the site can be indexed while that rule is there.', fix: 'Remove the blanket `Disallow: /`, or scope it to the paths that should stay private.' },
  { code: 'ROBOTS_BLOCKS_ANSWER_BOTS', source: 'audit', what: 'robots.txt blocks the crawlers that fetch a page when someone asks an assistant about it.', why: 'Blocking the user-triggered fetchers removes the site from AI answers without protecting anything, since the page is still public.', fix: 'Allow ChatGPT-User, Claude-User, Perplexity-User, OAI-SearchBot and similar; block the training crawlers instead if that is the intent.' },
  { code: 'SITEMAP_MISSING', source: 'audit', what: 'No usable sitemap was found.', why: 'A crawler has to guess which URLs matter, and new pages wait longer.', fix: 'Generate a sitemap and point robots.txt at it.' },
  { code: 'SITEMAP_MISSING_URLS', source: 'audit', what: 'Crawlable pages are missing from the sitemap.', why: 'Those pages depend on being found through links alone, which is slower and less certain.', fix: 'Add every page you want indexed to the sitemap, or drop the ones you do not.' },
  { code: 'SITEMAP_NOINDEX', source: 'audit', what: 'A page in the sitemap is marked noindex.', why: 'The sitemap asks crawlers to keep the URL and the page asks them to drop it. Both signals are spent and they cancel out.', fix: 'Remove the noindex if the page should rank, or take the URL out of the sitemap if it should not.' },
  { code: 'CANONICAL_MISSING', source: 'audit', what: 'The page has no canonical link.', why: 'With more than one URL for the same content, a crawler picks the winner itself.', fix: 'Add `<link rel="canonical">` with the absolute URL of the page, or let buildHead write it.' },
  { code: 'CANONICAL_RELATIVE', source: 'audit', what: 'The canonical is a path, not an absolute URL.', why: 'Search engines ignore a relative canonical, so the page competes with its own duplicates.', fix: 'Resolve it against the site URL, e.g. `https://yoursite.com/pricing`.' },
  { code: 'CANONICAL_ELSEWHERE', source: 'audit', what: 'The canonical points at a different URL.', why: 'The page is telling search engines it is a copy, so it will not rank on its own.', fix: 'If the page is a duplicate, that is correct; if it should rank, point the canonical at itself.' },
  { code: 'NOINDEX', source: 'audit', what: 'The page carries a noindex directive.', why: 'It cannot appear in results at all.', fix: 'Remove noindex from pages that should rank, and keep it on carts, accounts and search results.' },
  { code: 'LANG_MISSING', source: 'audit', what: 'The html element has no lang attribute.', why: 'Translation tools, screen readers and search engines all use it to know the language of the page.', fix: 'Add `<html lang="en">` with the language of the content.' },
  { code: 'VIEWPORT_MISSING', source: 'audit', what: 'There is no viewport meta tag.', why: 'A phone renders the page at desktop width and shrinks it, which counts against the page.', fix: 'Add `<meta name="viewport" content="width=device-width, initial-scale=1">`.' },
  { code: 'HREFLANG_MISSING_SELF', source: 'audit', what: 'The hreflang set does not include the page itself.', why: 'Google drops a set that does not reference itself, so every translation loses the connection.', fix: 'Add an entry for the page you are on, with its own locale, to the set.' },
  { code: 'HREFLANG_NO_XDEFAULT', source: 'audit', what: 'The hreflang set has no x-default.', why: 'A visitor whose language you do not publish has no page chosen for them.', fix: 'Add `x-default` pointing at the version a stranger should land on, usually the default locale.' },
  { code: 'TITLE_MISSING', source: 'audit', what: 'The page has no title.', why: 'The title is the link text in results; without it a search engine invents one.', fix: 'Write a title that says what the page is, in about 50 to 60 characters.' },
  { code: 'TITLE_TOO_LONG', source: 'audit', what: 'The title is longer than results show.', why: 'The end is cut, so the words that distinguish the page disappear.', fix: 'Trim to about 60 characters and put the distinguishing words first.' },
  { code: 'TITLE_TOO_SHORT', source: 'audit', what: 'The title is very short.', why: 'A short title usually misses the words people search for.', fix: 'Use the space: what the page is, and who it is for.' },
  { code: 'DUPLICATE_TITLE', source: 'audit', what: 'More than one page uses the same title.', why: 'Pages with identical titles compete with each other for the same query.', fix: 'Give every page its own title that names what that page is.' },
  { code: 'DESCRIPTION_MISSING', source: 'audit', what: 'The page has no meta description.', why: 'A search engine writes the snippet itself, and it is rarely the sentence you would pick.', fix: 'Write 120 to 155 characters that answer the title.' },
  { code: 'DESCRIPTION_TOO_LONG', source: 'audit', what: 'The meta description is longer than the snippet.', why: 'It gets cut mid-sentence.', fix: 'Keep it to about 155 characters.' },
  { code: 'DUPLICATE_DESCRIPTION', source: 'audit', what: 'Several pages share a meta description.', why: 'A reused description reads as boilerplate and stops matching the page.', fix: 'Write a description per page, or leave it out and let the engine choose.' },
  { code: 'H1_MISSING', source: 'audit', what: 'The page has no h1.', why: 'The h1 is the strongest statement of what the page is about.', fix: 'Add one h1 that names the page, and use h2 for the sections under it.' },
  { code: 'H1_MULTIPLE', source: 'audit', what: 'The page has more than one h1.', why: 'Two h1s leave a machine guessing which one is the topic.', fix: 'Keep one h1 and move the rest to h2.' },
  { code: 'HEADING_MULTIPLE_H1', source: 'audit', what: 'The page has more than one level-one heading.', why: 'The outline stops being a single statement of the page topic.', fix: 'Keep one h1 and demote the others to h2.' },
  { code: 'HEADING_SKIP', source: 'audit', what: 'A heading jumps a level, for example h1 to h3.', why: 'Skipped levels break the outline a crawler and a screen reader read the page from.', fix: 'Step through the levels in order.' },
  { code: 'THIN_CONTENT', source: 'audit', what: 'The page has very little visible text.', why: 'There is not enough for a search engine to decide what the page is for.', fix: 'Add the text a person would need: what it is, who it is for, what it costs, what happens next.' },
  { code: 'IMAGE_ALT_MISSING', source: 'audit', what: 'Images have no alt text.', why: 'Screen readers skip them and image search cannot read them.', fix: 'Describe each image in alt, and use alt="" for decoration.' },
  { code: 'LINK_EMPTY_TEXT', source: 'audit', what: 'Links have no readable text.', why: 'A crawler cannot tell an icon link from decoration, and a screen reader reads it as "link".', fix: 'Give every link text, or an aria-label, that says where it goes.' },
  { code: 'NO_MAIN_LANDMARK', source: 'audit', what: 'The page has no main landmark.', why: 'A screen reader cannot skip the navigation, and a reader cannot tell where the content starts.', fix: 'Wrap the content in `<main>`.' },
  { code: 'FORM_INPUT_NO_LABEL', source: 'audit', what: 'Form inputs have no label.', why: 'A placeholder is not a label: it disappears on typing and screen readers may not announce it.', fix: 'Give each input a `<label for>` or an aria-label.' },
  { code: 'OG_INCOMPLETE', source: 'audit', what: 'Open Graph tags are missing or incomplete.', why: 'A shared link renders as a bare URL instead of a card.', fix: 'Add og:title, og:description and og:image at 1200 by 630.' },
  { code: 'TWITTER_CARD_MISSING', source: 'audit', what: 'There is no twitter:card tag.', why: 'X falls back to Open Graph, but the card type decides the layout.', fix: 'Add `twitter:card` (summary_large_image for most pages) and `twitter:image`.' },
  { code: 'JSONLD_MISSING', source: 'audit', what: 'The page has no JSON-LD.', why: 'Structured data is what makes a page eligible for rich results and what tells an answer engine which entity it is looking at.', fix: 'Describe the page: Organization and WebSite on the home page, Article on posts, Product on products.' },
  { code: 'JSONLD_INVALID', source: 'audit', what: 'A JSON-LD block does not parse.', why: 'A block that does not parse is ignored completely.', fix: 'Validate the JSON, and escape `<` in any string that comes from content.' },
  { code: 'HREFLANG_MISSING_XDEFAULT', source: 'build', what: 'The hreflang set has no x-default.', why: 'A visitor whose language you do not publish has no page chosen for them.', fix: 'Add x-default pointing at the version a stranger should land on.' },
  { code: 'DUPLICATE_JSONLD_ID', source: 'build', what: 'Two JSON-LD nodes share an @id.', why: 'Parsers merge them unpredictably, so one description of the entity overwrites the other.', fix: 'Merge them on purpose with jsonLdGraph, or give each node its own @id.' },
  { code: 'JSONLD_DUPLICATE_ID', source: 'audit', what: 'Two nodes share an @id.', why: 'Parsers merge them unpredictably.', fix: 'Merge them on purpose with jsonLdGraph, or give each node its own @id.' },
  { code: 'JSONLD_NO_ARTICLE_TYPE', source: 'audit', what: 'A long page has JSON-LD but nothing that describes the content itself.', why: 'Organization and WebSite say what the site is, not what the page is.', fix: 'Add a node for the page itself: Article or BlogPosting for a post, Product for a product, ProfilePage with a Person for a profile, CollectionPage with an ItemList for a category, WebPage as the general case. Any type ending in Page counts, and so does a node whose url or mainEntityOfPage is this page.' },
  { code: 'LLMS_MISSING', source: 'audit', what: 'There is no llms.txt.', why: 'It is a cheap way to give an assistant a clean summary and a map of the site.', fix: 'Generate one with buildLlmsTxt, or `seoforge build`.' },
  { code: 'LLMS_NO_TITLE', source: 'audit', what: 'llms.txt has no level-one heading.', why: 'The convention starts with the site name as an h1.', fix: 'Start the file with `# Your site name`.' },
  { code: 'LLMS_NO_SUMMARY', source: 'audit', what: 'llms.txt has no summary blockquote.', why: 'The blockquote is the one line a reader sees first.', fix: 'Add `> One sentence about the site.` under the heading.' },
  { code: 'RELATIVE_CANONICAL', source: 'build', what: 'A canonical was built as a path.', why: 'Search engines ignore a canonical without a domain.', fix: 'Set site.url to the absolute origin so every canonical resolves against it.' },
  { code: 'MISSING_LASTMOD', source: 'build', what: 'A sitemap entry has no lastmod.', why: 'A crawler cannot tell what changed, so it re-fetches everything or nothing.', fix: 'Set lastmod from the content itself, not the build time.' },
  { code: 'INVALID_LASTMOD', source: 'build', what: 'A lastmod does not parse as a date.', why: 'An invalid date is ignored, and the entry looks undated.', fix: 'Use an ISO date string or a Date object.' },
  { code: 'INVALID_CHANGEFREQ', source: 'build', what: 'A changefreq is not one of the protocol values.', why: 'The value is ignored.', fix: 'Use always, hourly, daily, weekly, monthly, yearly or never.' },
  { code: 'PRIORITY_OUT_OF_RANGE', source: 'build', what: 'A priority is outside 0 to 1.', why: 'The value is ignored.', fix: 'Use a number from 0 to 1.' },
  { code: 'DUPLICATE_ROUTE', source: 'build', what: 'The same URL appears twice in the route list.', why: 'Duplicate entries make the sitemap and llms.txt confusing, and the last one wins silently.', fix: 'Keep one entry per URL.' },
  { code: 'HREFLANG_INVALID_CODE', source: 'build', what: 'An hreflang is not a language code.', why: 'An invalid code is ignored, and the set can fail with it.', fix: 'Use ISO 639-1 codes such as en or ar, optionally with a region: en-GB.' },
  { code: 'HREFLANG_RELATIVE', source: 'build', what: 'An hreflang href is a path.', why: 'Alternates have to be absolute to be followed.', fix: 'Give the full URL, or let seoforge resolve it against site.url.' },
  { code: 'HREFLANG_NONE', source: 'build', what: 'The page has no hreflang alternates.', why: 'Nothing is wrong for a single-language site; a translated site without them shows the wrong language.', fix: 'For a multi-language site, give each page the full set with hreflangMatrix.' },
  { code: 'NOINDEX_IN_SITEMAP', source: 'build', what: 'A page marked noindex is still listed in the sitemap.', why: 'It wastes crawl budget and the two signals contradict each other.', fix: 'Exclude the page from the sitemap, or drop the noindex.' },
  { code: 'OG_IMAGE_MISSING', source: 'build', what: 'There is no og:image.', why: 'Shared links show a blank card.', fix: 'Set site.image, or generate a card per page with ogImagePng.' },
  { code: 'ROBOTS_MISSING_SITEMAP', source: 'build', what: 'robots.txt was built without a Sitemap line.', why: 'A crawler has no shortcut to the URL list.', fix: 'Pass sitemaps, or let buildSeo add the sitemap it generates.' },
  { code: 'ROBOTS_NO_AI_GROUPS', source: 'build', what: 'robots.txt has no rules for AI crawlers.', why: 'The default is to say nothing, which leaves training and answer crawlers on the same footing.', fix: 'Set `robots.ai` to deny-training, deny-all or an explicit per-crawler map.' },
  { code: 'SITE_URL_INSECURE', source: 'build', what: 'site.url uses http.', why: 'Every canonical, loc and alternate inherits it.', fix: 'Set site.url to the https origin.' },
  { code: 'SITE_URL_NOT_ABSOLUTE', source: 'build', what: 'site.url is not an absolute URL.', why: 'Nothing can resolve against it.', fix: 'Use the full origin, e.g. https://yoursite.com.' },
  { code: 'ROUTE_URL_INSECURE', source: 'build', what: 'A route resolves to http.', why: 'The entry will be indexed as an insecure URL.', fix: 'Use a path, or an https URL.' },
  { code: 'ROUTE_URL_INVALID', source: 'build', what: 'A route URL cannot be resolved.', why: 'The entry is written as typed and will not match the page.', fix: 'Use a path that starts with / or an absolute URL.' },
  { code: 'SITEMAP_TOO_LARGE', source: 'build', what: 'The sitemap has more than 50,000 URLs.', why: 'The protocol caps a single file at 50,000 URLs and 50 MB.', fix: 'Let buildSitemapFiles split it into an index, which it does automatically.' },
  { code: 'SITEMAP_RELATIVE_LOC', source: 'build', what: 'A sitemap loc is not absolute.', why: 'Crawlers ignore it.', fix: 'Set site.url so every loc resolves, or pass absolute URLs.' },
  { code: 'SITEMAP_MISSING_DECLARATION', source: 'build', what: 'The sitemap is not declared in robots.txt.', why: 'The file exists but nothing points at it.', fix: 'Let buildSeo write the Sitemap line, or add it to robots.sitemaps.' },
  { code: 'SITE_NAME_MISSING', source: 'build', what: 'site.name is empty.', why: 'It is the Organization name, the llms.txt title and the fallback page title.', fix: 'Set it to the name people know the site by.' },
  { code: 'CANONICAL_TRAILING_SLASH', source: 'build', what: 'A canonical and its route disagree about the trailing slash.', why: 'The two URLs are treated as different pages.', fix: 'Pick one form and set sitemap.trailingSlash to enforce it.' },
  { code: 'JSONLD_INVALID_JSON', source: 'build', what: 'The JSON-LD block does not parse.', why: 'It is ignored entirely.', fix: 'Build it with the typed builders and serializeJsonLd.' },
  { code: 'JSONLD_MISSING_TYPE', source: 'build', what: 'A node has no @type.', why: 'No consumer can use a node without a type.', fix: 'Give every node an @type.' },
  { code: 'JSONLD_REPEATED_CONTEXT', source: 'build', what: 'A node repeats @context inside the graph.', why: 'Only the top level needs it, and repeats confuse some parsers.', fix: 'Use jsonLdGraph, which puts one @context at the top.' },
  { code: 'LLMS_MISSING_TITLE', source: 'build', what: 'The generated llms.txt has no title.', why: 'The convention starts with the site name.', fix: 'Set site.name.' },
  { code: 'LLMS_MISSING_SUMMARY', source: 'build', what: 'The generated llms.txt has no summary.', why: 'The blockquote is the first thing a reader sees.', fix: 'Set site.description or llms.summary.' },
  { code: 'JSONLD_MISSING_REQUIRED', source: 'jsonld', what: 'A JSON-LD node is missing a property its type requires.', why: 'Consumers drop the node without it.', fix: 'Add the property: name on an Organization, price and priceCurrency on an Offer, headline and datePublished on an Article.' },
  { code: 'JSONLD_MISSING_RECOMMENDED', source: 'jsonld', what: 'A JSON-LD node is missing a recommended property.', why: 'Recommended properties are what rich results and answer engines read.', fix: 'Add the property the message names, or pass it in the builder input.' },
  { code: 'JSONLD_BAD_DATE', source: 'jsonld', what: 'A date property does not parse.', why: 'An invalid date is ignored, and the node looks incomplete.', fix: 'Use an ISO 8601 date, e.g. 2026-12-19.' },
  { code: 'JSONLD_RELATIVE_URL', source: 'jsonld', what: 'A URL property is relative.', why: 'Search engines ignore relative values in JSON-LD.', fix: 'Use the absolute URL.' },
  { code: 'JSONLD_BAD_PRICE', source: 'jsonld', what: 'A price is not a number.', why: 'A price a consumer cannot read is a price it will not show.', fix: 'Use a number or a numeric string, and put the currency in priceCurrency.' },
];

const BY_CODE = new Map(DOCS.map((doc) => [doc.code, doc]));

/** Every rule the package can explain. */
export function listRules(): RuleDoc[] {
  return [...DOCS].sort((a, b) => a.code.localeCompare(b.code));
}

/** The documentation for one rule code, or undefined when there is none. */
export function explainRule(code: string): RuleDoc | undefined {
  return BY_CODE.get(code.trim().toUpperCase());
}

/** A config type, documented the same way a rule is, so the CLI can answer for both. */
export interface TypeDoc {
  name: string;
  /** What it is, in one line. */
  what: string;
  /** Its fields, in the order they matter. */
  fields: Array<{ name: string; what: string }>;
}

const TYPES: TypeDoc[] = [
  {
    name: 'SiteInfo',
    what: 'The site itself, the object every canonical, loc, hreflang entry and social card resolves against. Pass it as `site` to buildSeo, buildHead, buildLlmsTxt or any generator.',
    fields: [
      { name: 'name', what: 'The site name, as it appears in Open Graph cards, llms.txt and JSON-LD. Required.' },
      { name: 'url', what: 'The absolute https origin, e.g. https://example.com. Required, and the one field to get right: everything else is resolved against it.' },
      { name: 'description', what: 'One or two sentences about the site. Used as the fallback meta description and in llms.txt.' },
      { name: 'locale', what: 'Default locale, e.g. en, en_US or ar-EG. Becomes og:locale and the hreflang default.' },
      { name: 'logo', what: 'Path or URL to the logo. Used by Organization JSON-LD.' },
      { name: 'twitter', what: 'The X handle, with or without the leading @. Becomes twitter:site.' },
      { name: 'sameAs', what: 'Profile URLs for the same organisation: social accounts, GitHub, a knowledge panel source.' },
      { name: 'email', what: 'Contact address, for Organization JSON-LD.' },
      { name: 'phone', what: 'Contact phone, for Organization JSON-LD.' },
      { name: 'address', what: 'A PostalAddress: streetAddress, addressLocality, addressRegion, postalCode, addressCountry.' },
      { name: 'image', what: 'The default social card, 1200 by 630. Every page with no images of its own falls back to it; without it, OG_IMAGE_MISSING fires.' },
    ],
  },
];

const TYPES_BY_NAME = new Map(TYPES.map((doc) => [doc.name.toLowerCase(), doc]));

/** Every config type the package can explain, in name order. */
export function listTypes(): TypeDoc[] {
  return [...TYPES].sort((a, b) => a.name.localeCompare(b.name));
}

export function explainType(name: string): TypeDoc | undefined {
  return TYPES_BY_NAME.get(name.trim().toLowerCase());
}

/** A type's documentation as a block of text, for a terminal. */
export function formatType(doc: TypeDoc): string {
  const width = Math.max(...doc.fields.map((field) => field.name.length));
  return [
    `${doc.name} (type)`,
    '',
    `What it is: ${doc.what}`,
    '',
    'Fields:',
    ...doc.fields.map((field) => `  ${field.name.padEnd(width)}  ${field.what}`),
  ].join('\n');
}

/** The documentation as a block of text, for a terminal or a README. */
export function formatRule(doc: RuleDoc): string {
  return [
    `${doc.code} (${doc.source})`,
    '',
    `What it saw: ${doc.what}`,
    `Why it matters: ${doc.why}`,
    `How to fix it: ${doc.fix}`,
  ].join('\n');
}
