/** How often a page is likely to change. Matches the sitemap protocol. */
export type ChangeFreq = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';

export const CHANGE_FREQS: readonly ChangeFreq[] = [
  'always',
  'hourly',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'never',
];

export interface PostalAddress {
  streetAddress?: string;
  addressLocality?: string;
  addressRegion?: string;
  postalCode?: string;
  addressCountry?: string;
}

export interface ImageEntry {
  /** Absolute URL, or a path resolved against the site URL. */
  url: string;
  title?: string;
  caption?: string;
  /** "latitude,longitude" */
  geoLocation?: string;
  /** URL of a license describing the image. */
  license?: string;
}

/** One page on the site. Drives the sitemap, llms.txt and (optionally) page head tags. */
export interface RouteEntry {
  /** Path (`/pricing`) or absolute URL. Paths are resolved against `site.url`. */
  url: string;
  /** Used by llms.txt and llms-full.txt as the link label. */
  title?: string;
  /** One or two sentences. Used by llms.txt and as a meta description fallback. */
  description?: string;
  /** ISO date, or a Date. Emitted as `<lastmod>`. */
  lastmod?: string | Date;
  changefreq?: ChangeFreq;
  priority?: number;
  images?: ImageEntry[];
  /**
   * hreflang alternates for this page, either as a locale map
   * (`{ en: '/pricing', ar: '/ar/pricing' }`) or explicit pairs.
   * Include the page itself so the set is self-referencing.
   */
  alternates?: Record<string, string> | RouteAlternate[];
  /** Section heading used to group the link in llms.txt. */
  section?: string;
  /** Full page text. Only used by llms-full.txt. */
  content?: string;
  /** Keep the page out of the sitemap and llms.txt. */
  exclude?: boolean;
  /** Marks the page noindex in generated head tags. */
  noindex?: boolean;
}

export interface RouteAlternate {
  hreflang: string;
  href: string;
}

export interface SitemapOptions {
  /** Absolute site origin, e.g. `https://example.com`. */
  siteUrl: string;
  routes: RouteEntry[];
  defaultChangefreq?: ChangeFreq;
  defaultPriority?: number;
  /** Indent the XML. Default true. */
  pretty?: boolean;
  /** Emit `xhtml:link` alternates. Default true. */
  includeAlternates?: boolean;
  /** `preserve` (default), `always` or `never`. */
  trailingSlash?: 'preserve' | 'always' | 'never';
  /** File name used by the generated index when the sitemap is split. */
  indexFileName?: string;
}

export interface RobotsGroup {
  /** One user agent, or several that share the same rules. */
  userAgent: string | string[];
  allow?: string[];
  disallow?: string[];
  crawlDelay?: number;
}

/**
 * Preset policies for crawlers that feed AI answers.
 * - `allow-all`: no AI-specific rules.
 * - `deny-training`: block crawlers that collect training data, keep search and user-triggered fetchers open.
 * - `deny-all`: block every known AI crawler.
 */
/** What one crawler may do. The object form carries its own path rules. */
export type AiCrawlerRule =
  | 'allow'
  | 'deny'
  | { allow?: string[]; disallow?: string[]; crawlDelay?: number };

/**
 * Per-crawler rules. Keys are crawler tokens (`GPTBot`) or vendor names
 * (`OpenAI`), which expand to every crawler that vendor runs.
 */
export type AiCrawlerPolicy =
  | 'allow-all'
  | 'deny-training'
  | 'deny-all'
  | Record<string, AiCrawlerRule>;

export interface RobotsOptions {
  /** Rules for everyone else. Defaults to `User-agent: *` + `Allow: /`. */
  rules?: RobotsGroup[];
  ai?: AiCrawlerPolicy;
  /** Sitemap URLs. Defaults to the sitemap this package generates. */
  sitemaps?: string[];
  /** Yandex `Host:` directive. */
  host?: string;
  /** Write the header comment. Default true. */
  comments?: boolean;
}

export interface LlmsPage {
  title: string;
  url: string;
  /** Short description, shown in llms.txt. */
  description?: string;
  /** Longer text, only used in llms-full.txt. */
  content?: string;
  lastUpdated?: string | Date;
  section?: string;
}

export interface LlmsSection {
  name: string;
  pages: LlmsPage[];
}

export interface LlmsOptions {
  /** The one-line summary that goes in the blockquote. Defaults to `site.description`. */
  summary?: string;
  /** Free-form detail paragraph(s) below the summary. */
  details?: string;
  /** Explicit sections. When omitted, sections are derived from routes. */
  sections?: LlmsSection[];
  /** Include pages that have no title. Default false. */
  includeUntitled?: boolean;
  /**
   * Add a "Crawler policy" section listing which crawlers may use the site,
   * generated from the same `robots.ai` policy, so the two files cannot drift.
   */
  crawlerPolicy?: boolean;
}

export interface SiteInfo {
  name: string;
  /** Absolute origin, e.g. `https://example.com`. */
  url: string;
  description?: string;
  /** Default locale, e.g. `en` or `en_US`. */
  locale?: string;
  logo?: string;
  /** Twitter/X handle, with or without the leading `@`. */
  twitter?: string;
  sameAs?: string[];
  email?: string;
  phone?: string;
  address?: PostalAddress;
  /** Default social card image. */
  image?: string;
}

export type PageType = 'website' | 'article' | 'product' | 'profile';

export interface PageMeta {
  /** Path or absolute URL. */
  url: string;
  title: string;
  description?: string;
  type?: PageType;
  images?: Array<{ url: string; alt?: string; width?: number; height?: number }>;
  locale?: string;
  alternates?: Record<string, string> | RouteAlternate[];
  publishedTime?: string | Date;
  modifiedTime?: string | Date;
  author?: string;
  noindex?: boolean;
  nofollow?: boolean;
}

export interface RobotsMetaOptions {
  index?: boolean;
  follow?: boolean;
  /** `-1` means no limit. */
  maxSnippet?: number;
  maxImagePreview?: 'none' | 'standard' | 'large';
  maxVideoPreview?: number;
}

export interface MetaTag {
  tag: 'meta' | 'link' | 'title';
  name?: string;
  property?: string;
  rel?: string;
  href?: string;
  content?: string;
  hreflang?: string;
}

export interface HeadResult {
  tags: MetaTag[];
  /** The tags rendered as HTML, ready to drop into `<head>`. */
  html: string;
  canonical: string;
  alternates: Record<string, string>;
  robots: string;
  title: string;
}

export type IssueSeverity = 'error' | 'warning' | 'info';

export interface Issue {
  code: string;
  severity: IssueSeverity;
  message: string;
  /** Where the problem is, when there is a specific target. */
  path?: string;
}

export interface SeoArtifacts {
  /** `sitemap.xml`, or the sitemap index when the site has more than 50,000 URLs. */
  sitemap: string;
  /** Present only when the sitemap was split. */
  sitemapIndex?: string;
  robots: string;
  llmsTxt: string;
  llmsFullTxt: string;
  /** The JSON-LD graph, serialized. Empty string when no nodes were given. */
  jsonLd: string;
  head: HeadResult;
  /** Every artifact keyed by file path, for adapters that write to disk. */
  files: Record<string, string>;
  /** Results of the built-in checks. */
  issues: Issue[];
}

export interface BuildSeoOptions {
  site: SiteInfo;
  routes?: RouteEntry[];
  robots?: RobotsOptions;
  llms?: LlmsOptions;
  /** Page to build head tags for. Defaults to the site home page. */
  page?: PageMeta;
  /** Add an Organization node. Pass `false` to skip. */
  organization?: OrganizationInput | false;
  /** Add a WebSite node. Pass `false` to skip. */
  webSite?: WebSiteInput | false;
  /** Extra JSON-LD nodes, merged into the graph. */
  graph?: JsonLdNode[];
  /** Robots meta directives for the generated head tags. */
  robotsMeta?: RobotsMetaOptions;
  sitemap?: Omit<SitemapOptions, 'siteUrl' | 'routes'>;
  /** Run the built-in checks. Default true. */
  validate?: boolean;
  /** Also check the JSON-LD graph against the properties each type expects. Default false. */
  jsonLdChecks?: boolean;
}

export type JsonLdNode = { '@type': string | string[]; '@id'?: string } & Record<string, unknown>;

export interface PersonRef {
  name: string;
  url?: string;
  sameAs?: string[];
  /** Set `Organization` to describe a company instead of a person. */
  type?: string;
}

export interface OrganizationInput {
  name: string;
  url: string;
  logo?: string;
  description?: string;
  sameAs?: string[];
  email?: string;
  telephone?: string;
  address?: PostalAddress;
  foundingDate?: string;
  founders?: PersonRef[];
  /** Defaults to `https://schema.org/Organization`. Use e.g. `OnlineStore`. */
  type?: string;
}

export interface WebSiteInput {
  name: string;
  url: string;
  description?: string;
  inLanguage?: string;
  /** Adds a SearchAction for `https://example.com/search?q={search_term_string}`. */
  searchUrlTemplate?: string;
  publisherId?: string;
}

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface ArticleInput {
  headline: string;
  url: string;
  datePublished: string | Date;
  dateModified?: string | Date;
  author: PersonRef | OrganizationInput;
  publisher: PersonRef | OrganizationInput;
  image?: string | string[];
  description?: string;
  articleSection?: string;
  keywords?: string[];
  inLanguage?: string;
  type?: 'Article' | 'BlogPosting' | 'NewsArticle' | 'TechArticle';
}

export interface OfferInput {
  price: number | string;
  priceCurrency: string;
  url?: string;
  availability?: 'InStock' | 'OutOfStock' | 'PreOrder' | 'BackOrder' | 'SoldOut' | 'LimitedAvailability';
  priceValidUntil?: string | Date;
  itemCondition?: 'NewCondition' | 'UsedCondition' | 'RefurbishedCondition';
  seller?: PersonRef | OrganizationInput;
}

export interface ProductInput {
  name: string;
  url: string;
  description?: string;
  image?: string | string[];
  sku?: string;
  gtin?: string;
  mpn?: string;
  brand?: string | PersonRef | OrganizationInput;
  category?: string;
  offers?: OfferInput | OfferInput[];
  aggregateRating?: { ratingValue: number; reviewCount: number; bestRating?: number };
  reviews?: Array<{ author: string; ratingValue: number; body?: string; datePublished?: string | Date }>;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface SoftwareApplicationInput {
  name: string;
  url: string;
  /** e.g. `BusinessApplication`, `DeveloperApplication`, `EducationalApplication`. */
  applicationCategory: string;
  /** e.g. `Web`, `iOS`, `Android`, `Windows, macOS, Linux`. */
  operatingSystem: string;
  description?: string;
  image?: string | string[];
  screenshot?: string | string[];
  softwareVersion?: string;
  featureList?: string[];
  offers?: OfferInput;
  aggregateRating?: { ratingValue: number; reviewCount: number; bestRating?: number };
  publisher?: PersonRef | OrganizationInput;
  inLanguage?: string;
  /** Defaults to `SoftwareApplication`. Use `WebApplication` or `MobileApplication` when that is more accurate. */
  type?: string;
}

export interface ItemListInput {
  items: Array<{ name: string; url: string; description?: string }>;
  name?: string;
  url?: string;
  itemListOrder?: 'Ascending' | 'Descending' | 'Unordered';
  /** Defaults to `ItemList`. */
  type?: string;
}

export interface EventInput {
  name: string;
  startDate: string | Date;
  location: { name: string; address?: PostalAddress; url?: string };
  endDate?: string | Date;
  description?: string;
  url?: string;
  image?: string | string[];
  eventStatus?: 'EventScheduled' | 'EventCancelled' | 'EventPostponed' | 'EventRescheduled';
  eventAttendanceMode?: 'OfflineEventAttendanceMode' | 'OnlineEventAttendanceMode' | 'MixedEventAttendanceMode';
  offers?: OfferInput | OfferInput[];
  performer?: PersonRef[];
  organizer?: PersonRef | OrganizationInput;
  /** Defaults to `Event`. */
  type?: string;
}

export interface VideoObjectInput {
  name: string;
  description: string;
  thumbnailUrl: string | string[];
  uploadDate: string | Date;
  url?: string;
  contentUrl?: string;
  embedUrl?: string;
  /** ISO 8601 duration, e.g. `PT1M33S`. */
  duration?: string;
  expires?: string | Date;
  regionsAllowed?: string;
  publisher?: PersonRef | OrganizationInput;
  isFamilyFriendly?: boolean;
}

export interface LocalBusinessInput {
  name: string;
  url: string;
  address: PostalAddress;
  telephone?: string;
  description?: string;
  image?: string | string[];
  priceRange?: string;
  sameAs?: string[];
  geo?: { latitude: number; longitude: number };
  openingHours?: Array<{ days: string[]; opens: string; closes: string }>;
  areaServed?: string | string[];
  /** Defaults to `LocalBusiness`. */
  type?: string;
}
