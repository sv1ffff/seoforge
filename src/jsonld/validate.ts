import type { Issue, IssueSeverity } from '../types.js';

interface TypeRule {
  required: string[];
  recommended: string[];
}

/**
 * Required and recommended properties, from the schema.org type pages and the
 * rich-result documentation of the search engines that consume them.
 */
const RULES: Record<string, TypeRule> = {
  Organization: { required: ['name'], recommended: ['url', 'logo', 'sameAs'] },
  WebSite: { required: ['name', 'url'], recommended: ['potentialAction'] },
  Person: { required: ['name'], recommended: ['url', 'sameAs'] },
  BreadcrumbList: { required: ['itemListElement'], recommended: [] },
  ListItem: { required: ['position', 'name'], recommended: ['item'] },
  Article: { required: ['headline', 'author', 'datePublished'], recommended: ['image', 'dateModified', 'publisher'] },
  BlogPosting: { required: ['headline', 'author', 'datePublished'], recommended: ['image', 'dateModified', 'publisher'] },
  NewsArticle: { required: ['headline', 'author', 'datePublished'], recommended: ['image', 'dateModified', 'publisher'] },
  TechArticle: { required: ['headline', 'author', 'datePublished'], recommended: ['image', 'dateModified'] },
  Product: { required: ['name'], recommended: ['image', 'description', 'offers', 'brand', 'sku'] },
  Offer: { required: ['price', 'priceCurrency'], recommended: ['availability', 'url'] },
  AggregateOffer: { required: ['lowPrice', 'priceCurrency'], recommended: ['highPrice', 'offerCount'] },
  AggregateRating: { required: ['ratingValue', 'reviewCount'], recommended: ['bestRating', 'worstRating'] },
  FAQPage: { required: ['mainEntity'], recommended: [] },
  Question: { required: ['name', 'acceptedAnswer'], recommended: [] },
  Answer: { required: ['text'], recommended: [] },
  Event: { required: ['name', 'startDate', 'location'], recommended: ['endDate', 'image', 'offers', 'eventStatus'] },
  Place: { required: ['name'], recommended: ['address'] },
  VideoObject: { required: ['name', 'description', 'thumbnailUrl', 'uploadDate'], recommended: ['duration', 'contentUrl', 'embedUrl'] },
  LocalBusiness: { required: ['name', 'address'], recommended: ['telephone', 'openingHoursSpecification', 'priceRange'] },
  SoftwareApplication: { required: ['name', 'applicationCategory', 'operatingSystem'], recommended: ['offers', 'aggregateRating'] },
  MobileApplication: { required: ['name', 'applicationCategory', 'operatingSystem'], recommended: ['offers'] },
  WebApplication: { required: ['name', 'applicationCategory'], recommended: ['offers'] },
  ItemList: { required: ['itemListElement'], recommended: [] },
  Service: { required: ['name'], recommended: ['provider', 'areaServed'] },
  Recipe: { required: ['name', 'recipeIngredient', 'recipeInstructions'], recommended: ['image', 'author'] },
};

const DATE_PROPERTIES = ['datePublished', 'dateModified', 'startDate', 'endDate', 'uploadDate', 'datePosted', 'validThrough'];
const URL_PROPERTIES = ['url', 'image', 'logo', 'thumbnailUrl', 'contentUrl', 'embedUrl', 'sameAs', 'item'];
const PRICE_PROPERTIES = ['price', 'lowPrice', 'highPrice'];

export interface JsonLdValidationOptions {
  /** Severity for a recommended property that is missing. Default `warning`. */
  recommendedSeverity?: IssueSeverity;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typesOf(node: Record<string, unknown>): string[] {
  const type = node['@type'];
  if (typeof type === 'string') return [type.replace(/^schema:/, '')];
  if (Array.isArray(type)) return type.filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.replace(/^schema:/, ''));
  return [];
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
}

function collectNodes(input: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(input)) {
    for (const entry of input) collectNodes(entry, out);
    return out;
  }
  if (!isPlainObject(input)) return out;

  const graph = input['@graph'];
  if (Array.isArray(graph)) {
    for (const entry of graph) collectNodes(entry, out);
    return out;
  }

  out.push(input);
  for (const value of Object.values(input)) {
    if (Array.isArray(value) || isPlainObject(value)) collectNodes(value, out);
  }
  return out;
}

function checkUrls(node: Record<string, unknown>, label: string, push: (code: string, severity: IssueSeverity, message: string, path?: string) => void): void {
  for (const property of URL_PROPERTIES) {
    const value = node[property];
    const values = Array.isArray(value) ? value : [value];
    for (const entry of values) {
      if (typeof entry !== 'string' || entry.trim() === '') continue;
      if (!/^https?:\/\//i.test(entry)) {
        push('JSONLD_RELATIVE_URL', 'warning', `${label}.${property} is "${entry}", which is not an absolute URL. Search engines ignore relative values in JSON-LD.`, property);
      }
    }
  }
}

function checkDates(node: Record<string, unknown>, label: string, push: (code: string, severity: IssueSeverity, message: string, path?: string) => void): void {
  for (const property of DATE_PROPERTIES) {
    const value = node[property];
    if (typeof value !== 'string' || value.trim() === '') continue;
    if (Number.isNaN(Date.parse(value))) {
      push('JSONLD_BAD_DATE', 'error', `${label}.${property} is "${value}", which does not parse as a date.`, property);
    }
  }
}

function checkPrices(node: Record<string, unknown>, label: string, push: (code: string, severity: IssueSeverity, message: string, path?: string) => void): void {
  for (const property of PRICE_PROPERTIES) {
    const value = node[property];
    if (value === undefined) continue;
    const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
    if (!Number.isFinite(number) || number < 0) {
      push('JSONLD_BAD_PRICE', 'error', `${label}.${property} is "${String(value)}", which is not a price. Use a number or a numeric string, and put the currency in priceCurrency.`, property);
    }
  }
}

/**
 * Checks a JSON-LD graph against the properties schema.org and the rich-result
 * documentation expect for each type. Returns issues; it never throws.
 *
 * ```ts
 * const issues = validateJsonLd(jsonLdGraph([product({ ... })]));
 * ```
 */
export function validateJsonLd(input: unknown, options: JsonLdValidationOptions = {}): Issue[] {
  const recommendedSeverity = options.recommendedSeverity ?? 'warning';
  const issues: Issue[] = [];
  const push = (code: string, severity: IssueSeverity, message: string, path?: string): void => {
    issues.push({ code, severity, message, ...(path ? { path } : {}) });
  };

  for (const node of collectNodes(input)) {
    const types = typesOf(node);
    if (types.length === 0) {
      if (Object.keys(node).length > 0) {
        push('JSONLD_MISSING_TYPE', 'error', 'A node has no @type, so no consumer can use it.');
      }
      continue;
    }

    for (const type of types) {
      const rule = RULES[type];
      if (!rule) continue;
      const label = type;

      for (const property of rule.required) {
        if (isEmpty(node[property])) {
          push('JSONLD_MISSING_REQUIRED', 'error', `${label} is missing ${property}, which the type requires. Consumers drop the node without it.`, property);
        }
      }
      for (const property of rule.recommended) {
        if (isEmpty(node[property])) {
          push('JSONLD_MISSING_RECOMMENDED', recommendedSeverity, `${label} has no ${property}. Recommended properties are what rich results and answer engines read.`, property);
        }
      }
    }

    checkUrls(node, types[0]!, push);
    checkDates(node, types[0]!, push);
    checkPrices(node, types[0]!, push);
  }

  return issues;
}
