export type {
  AiCrawlerPolicy,
  ArticleInput,
  BreadcrumbItem,
  BuildSeoOptions,
  EventInput,
  ItemListInput,
  ChangeFreq,
  FaqItem,
  HeadResult,
  ImageEntry,
  Issue,
  IssueSeverity,
  JsonLdNode,
  LlmsOptions,
  LlmsPage,
  LlmsSection,
  LocalBusinessInput,
  MetaTag,
  OfferInput,
  OrganizationInput,
  PageMeta,
  PageType,
  PersonRef,
  PostalAddress,
  ProductInput,
  RobotsGroup,
  RobotsMetaOptions,
  RobotsOptions,
  RouteAlternate,
  RouteEntry,
  SeoArtifacts,
  SiteInfo,
  SoftwareApplicationInput,
  VideoObjectInput,
  SitemapOptions,
  WebSiteInput,
} from './types.js';
export { CHANGE_FREQS } from './types.js';

export { buildSeo, normalizeSiteUrl } from './build.js';

export { artifactsFor, buildResponse, createSeoHandlers, type SeoHandlers, type SeoRouteHandler } from './http.js';

export {
  buildSitemap,
  buildSitemapFiles,
  sitemapUrls,
  SITEMAP_IMAGE_NAMESPACE,
  SITEMAP_MAX_URLS,
  SITEMAP_NAMESPACE,
  SITEMAP_XHTML_NAMESPACE,
  type SitemapFileSet,
} from './sitemap.js';

export { buildRobots, buildRobotsWithMeta, type RobotsBuildOptions, type RobotsResult } from './robots.js';

export { buildLlmsFullTxt, buildLlmsTxt, pagesFromRoutes, type LlmsBuildOptions } from './llms.js';

export { buildHead, renderTags, type HeadBuildOptions } from './head.js';
export { injectHead } from './inject.js';

export {
  buildAtomFeed,
  buildRssFeed,
  itemsFromRoutes,
  rfc822Date,
  type FeedItem,
  type FeedOptions,
} from './feed.js';

export {
  checkPage,
  checkPageSnapshot,
  decodeEntities,
  fetchPage,
  formatReport,
  parseAttributes,
  parsePage,
  type CheckOptions,
  type PageCheck,
  type PageSnapshot,
  type SiteFileReport,
} from './check.js';

export {
  AI_CRAWLERS,
  AI_CRAWLER_NAMES,
  aiCrawlerGroups,
  aiCrawlerVendors,
  aiPolicySummary,
  crawlersByPurpose,
  crawlersForVendor,
  isAiCrawler,
  type AiPolicySummary,
  type AiCrawler,
  type AiCrawlerGroupSet,
  type CrawlerPurpose,
} from './ai-crawlers.js';

export {
  article,
  breadcrumbList,
  clean,
  event,
  faqPage,
  itemList,
  jsonLdGraph,
  jsonLdScriptTag,
  localBusiness,
  nodeId,
  offer,
  organization,
  personOrOrganization,
  product,
  SCHEMA_CONTEXT,
  softwareApplication,
  serializeJsonLd,
  videoObject,
  webSite,
  type JsonLdGraph,
} from './jsonld/index.js';

export { validateSeo, isClean, formatIssues, type ValidationInput } from './validate.js';
export { validateJsonLd, type JsonLdValidationOptions } from './jsonld/validate.js';
export {
  ogImageDataUrl,
  ogImagePng,
  ogImageRaster,
  ogImageTags,
  textWidth,
  wrapText,
  type OgImageOptions,
  type OgTheme,
  type Raster,
} from './og/index.js';
export { lintHtml, formatLint, type LintOptions } from './lint.js';
export {
  explainRule,
  explainType,
  formatRule,
  formatType,
  listRules,
  listTypes,
  type RuleDoc,
  type TypeDoc,
} from './catalog.js';
export {
  SearchConsoleError,
  createSearchConsoleClient,
  fetchAccessToken,
  findOpportunities,
  summarizePerformance,
  type Opportunity,
  type OpportunityKind,
  type OpportunityOptions,
  type PerformanceSummary,
  type SearchAnalyticsQuery,
  type SearchAnalyticsResponse,
  type SearchAnalyticsRow,
  type SearchConsoleClient,
  type SearchConsoleCredentials,
  type SearchConsoleOptions,
  type SitemapEntry,
  type UrlInspectionResult,
} from './search-console.js';
export { monitorReport, pageReport, renderMonitorHtml, type DevMonitorReport, type DevPageReport } from './monitor.js';
export {
  detectMigrationSource,
  migrateConfig,
  migrateFromNextSeo,
  migrateFromNextSitemap,
  migrationNotes,
  renderMigratedConfig,
  type MigrationResult,
  type MigrationSource,
} from './migrate.js';
export {
  definePlugin,
  runPlugins,
  type PluginRule,
  type PluginRuleContext,
  type PluginRuleResult,
  type SeoPlugin,
} from './plugins.js';
export { PRESETS, sitePreset, type SitePreset, type SitePresetName } from './presets.js';
export {
  hreflangMatrix,
  localizedRoutes,
  type HreflangMatrixOptions,
  type LocalizedRoutesOptions,
} from './hreflang.js';

export { auditSite, AUDIT_USER_AGENT } from './audit/index.js';
export { compareAudits, formatComparison, type AuditComparison, type ScoreChange } from './audit/compare.js';
export { scoreBadge, type BadgeOptions } from './badge.js';
export {
  extractEntities,
  findProfiles,
  suggestInternalLinks,
  weakestPages,
  type Entity,
  type LinkSuggestion,
  type ProfileLink,
  type SuggestOptions,
} from './suggest.js';
export { faqFromHtml, faqNode, type FaqEntry } from './faq.js';
export {
  buildProductFeed,
  currencyFromLocale,
  formatPrice,
  type Availability,
  type ProductFeedItem,
  type ProductFeedOptions,
  type ProductShipping,
} from './product-feed.js';
export {
  INDEXNOW_ENDPOINT,
  indexNowKeyFile,
  isValidIndexNowKey,
  submitIndexNow,
  type IndexNowOptions,
  type IndexNowResult,
} from './indexnow.js';
export { auditToHtml, auditToMarkdown, formatAudit } from './audit/report.js';
export { scoreAudit } from './audit/score.js';
export { parseDocument, countWords, jsonLdTypes, type ParsedDocument } from './audit/parse.js';
export { parseRobots, robotsAllows, groupFor, type RobotsFile, type RobotsRule } from './audit/robots.js';
export { evaluatePage, evaluateSite, mergeIssues, makeIssue, duplicateJsonLdIds, type SiteContext } from './audit/rules.js';
export { comparableUrl, describeOrigin, isLocalHost, PRODUCTION } from './audit/origin.js';
export {
  AUDIT_CATEGORIES,
  CATEGORY_MAX,
  type AuditCategory,
  type AuditIssue,
  type AuditOptions,
  type AuditReport,
  type AuditScore,
  type AuditStats,
  type LlmsReport,
  type OriginProfile,
  type PageAudit,
  type RobotsReport,
  type SitemapReport,
} from './audit/types.js';

export { escapeHtml, escapeXml, renderXml, type XmlElement } from './xml.js';
export {
  addTrailingSlash,
  hreflangSet,
  isAbsoluteUrl,
  normalizeHreflang,
  normalizeTrailingSlash,
  resolveUrl,
  stripTrailingSlash,
  toAlternatePairs,
  toIsoDate,
} from './url.js';
