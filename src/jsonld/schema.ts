import type {
  ArticleInput,
  BreadcrumbItem,
  EventInput,
  FaqItem,
  ItemListInput,
  JsonLdNode,
  LocalBusinessInput,
  OfferInput,
  OrganizationInput,
  PersonRef,
  PostalAddress,
  ProductInput,
  SoftwareApplicationInput,
  VideoObjectInput,
  WebSiteInput,
} from '../types.js';
import { stripTrailingSlash } from '../url.js';

export const SCHEMA_CONTEXT = 'https://schema.org';

/** Builds a stable `@id` for a node: the page URL plus a fragment. */
export function nodeId(url: string, fragment: string): string {
  const hash = url.indexOf('#');
  const base = hash === -1 ? url : url.slice(0, hash);
  return `${stripTrailingSlash(base)}#${fragment}`;
}

/** Resolves a relative path against a base URL; leaves absolute URLs alone. */
function absoluteUrl(value: string, base: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
  try {
    return new URL(value, base).toString();
  } catch {
    return value;
  }
}

function imageList(value: string | string[], base: string): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.map((entry) => absoluteUrl(entry, base));
}

/** Drops undefined and null values, and empty arrays, at every level. */
export function clean<T>(value: T): T {
  if (Array.isArray(value)) {
    const items = value.map((item) => clean(item)).filter((item) => item !== undefined && item !== null);
    return items as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry === undefined || entry === null) continue;
      const cleaned = clean(entry);
      if (Array.isArray(cleaned) && cleaned.length === 0) continue;
      if (typeof cleaned === 'string' && cleaned.trim() === '') continue;
      out[key] = cleaned;
    }
    return out as T;
  }
  return value;
}

function addressNode(address: PostalAddress | undefined): Record<string, unknown> | undefined {
  if (!address) return undefined;
  return { '@type': 'PostalAddress', ...address };
}

function isOrganizationInput(value: PersonRef | OrganizationInput): value is OrganizationInput {
  if (typeof value.type === 'string') return !/^person$/i.test(value.type);
  return ['logo', 'email', 'telephone', 'address', 'founders', 'foundingDate'].some(
    (key) => key in (value as unknown as Record<string, unknown>),
  );
}

/** Turns a name/url reference into a Person or Organization node. */
export function personOrOrganization(value: PersonRef | OrganizationInput): JsonLdNode {
  if (isOrganizationInput(value)) return organization(value);
  const node: JsonLdNode = { '@type': 'Person', name: value.name };
  if (value.url) {
    node['@id'] = nodeId(value.url, 'person');
    node.url = value.url;
  }
  if (value.sameAs && value.sameAs.length > 0) node.sameAs = value.sameAs;
  return node;
}

export function organization(input: OrganizationInput): JsonLdNode {
  const node: JsonLdNode = {
    '@type': input.type ?? 'Organization',
    '@id': nodeId(input.url, 'organization'),
    name: input.name,
    url: input.url,
  };
  if (input.logo) node.logo = absoluteUrl(input.logo, input.url);
  if (input.description) node.description = input.description;
  if (input.sameAs && input.sameAs.length > 0) node.sameAs = input.sameAs;
  if (input.email) node.email = input.email;
  if (input.telephone) node.telephone = input.telephone;
  const address = addressNode(input.address);
  if (address) node.address = address;
  if (input.foundingDate) node.foundingDate = input.foundingDate;
  if (input.founders && input.founders.length > 0) {
    node.founder = input.founders.map((founder) => personOrOrganization(founder));
  }
  return clean(node);
}

export function webSite(input: WebSiteInput): JsonLdNode {
  const node: JsonLdNode = {
    '@type': 'WebSite',
    '@id': nodeId(input.url, 'website'),
    name: input.name,
    url: input.url,
  };
  if (input.description) node.description = input.description;
  if (input.inLanguage) node.inLanguage = input.inLanguage;
  if (input.publisherId) node.publisher = { '@id': input.publisherId };
  if (input.searchUrlTemplate) {
    node.potentialAction = {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: input.searchUrlTemplate,
      },
      'query-input': 'required name=search_term_string',
    };
  }
  return clean(node);
}

export function breadcrumbList(items: BreadcrumbItem[]): JsonLdNode {
  const last = items[items.length - 1];
  const node: JsonLdNode = {
    '@type': 'BreadcrumbList',
    ...(last ? { '@id': nodeId(last.url, 'breadcrumb') } : {}),
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
  return clean(node);
}

export function article(input: ArticleInput): JsonLdNode {
  const published = input.datePublished instanceof Date ? input.datePublished.toISOString() : input.datePublished;
  const modified =
    input.dateModified instanceof Date ? input.dateModified.toISOString() : (input.dateModified ?? published);

  const node: JsonLdNode = {
    '@type': input.type ?? 'Article',
    '@id': nodeId(input.url, 'article'),
    headline: input.headline,
    url: input.url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': input.url },
    datePublished: published,
    dateModified: modified,
    author: personOrOrganization(input.author),
    publisher: personOrOrganization(input.publisher),
  };
  if (input.description) node.description = input.description;
  if (input.image) node.image = imageList(input.image, input.url);
  if (input.articleSection) node.articleSection = input.articleSection;
  if (input.keywords && input.keywords.length > 0) node.keywords = input.keywords.join(', ');
  if (input.inLanguage) node.inLanguage = input.inLanguage;
  return clean(node);
}

const AVAILABILITY: Record<string, string> = {
  InStock: `${SCHEMA_CONTEXT}/InStock`,
  OutOfStock: `${SCHEMA_CONTEXT}/OutOfStock`,
  PreOrder: `${SCHEMA_CONTEXT}/PreOrder`,
  BackOrder: `${SCHEMA_CONTEXT}/BackOrder`,
  SoldOut: `${SCHEMA_CONTEXT}/SoldOut`,
  LimitedAvailability: `${SCHEMA_CONTEXT}/LimitedAvailability`,
};

const CONDITION: Record<string, string> = {
  NewCondition: `${SCHEMA_CONTEXT}/NewCondition`,
  UsedCondition: `${SCHEMA_CONTEXT}/UsedCondition`,
  RefurbishedCondition: `${SCHEMA_CONTEXT}/RefurbishedCondition`,
};

export function offer(input: OfferInput, id?: string): JsonLdNode {
  const node: JsonLdNode = {
    '@type': 'Offer',
    ...(id ? { '@id': id } : {}),
    price: typeof input.price === 'number' ? input.price.toFixed(2) : input.price,
    priceCurrency: input.priceCurrency.toUpperCase(),
  };
  if (input.url) node.url = input.url;
  if (input.availability) node.availability = AVAILABILITY[input.availability] ?? input.availability;
  if (input.itemCondition) node.itemCondition = CONDITION[input.itemCondition] ?? input.itemCondition;
  if (input.priceValidUntil) {
    node.priceValidUntil =
      input.priceValidUntil instanceof Date ? input.priceValidUntil.toISOString() : input.priceValidUntil;
  }
  if (input.seller) node.seller = personOrOrganization(input.seller);
  return clean(node);
}

export function product(input: ProductInput): JsonLdNode {
  const node: JsonLdNode = {
    '@type': 'Product',
    '@id': nodeId(input.url, 'product'),
    name: input.name,
    url: input.url,
  };
  if (input.description) node.description = input.description;
  if (input.image) node.image = imageList(input.image, input.url);
  if (input.sku) node.sku = input.sku;
  if (input.gtin) node.gtin = input.gtin;
  if (input.mpn) node.mpn = input.mpn;
  if (input.category) node.category = input.category;
  if (input.brand) {
    node.brand =
      typeof input.brand === 'string' ? { '@type': 'Brand', name: input.brand } : personOrOrganization(input.brand);
  }
  if (input.offers) {
    const offers = Array.isArray(input.offers) ? input.offers : [input.offers];
    node.offers = offers.map((entry) => offer(entry, nodeId(input.url, 'offer')));
  }
  if (input.aggregateRating) {
    node.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: input.aggregateRating.ratingValue,
      reviewCount: input.aggregateRating.reviewCount,
      ...(input.aggregateRating.bestRating ? { bestRating: input.aggregateRating.bestRating } : {}),
    };
  }
  if (input.reviews && input.reviews.length > 0) {
    node.review = input.reviews.map((review) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: review.author },
      reviewRating: { '@type': 'Rating', ratingValue: review.ratingValue },
      ...(review.body ? { reviewBody: review.body } : {}),
      ...(review.datePublished
        ? {
            datePublished:
              review.datePublished instanceof Date ? review.datePublished.toISOString() : review.datePublished,
          }
        : {}),
    }));
  }
  return clean(node);
}

export function faqPage(items: FaqItem[], options: { url?: string } = {}): JsonLdNode {
  const node: JsonLdNode = {
    '@type': 'FAQPage',
    ...(options.url ? { '@id': nodeId(options.url, 'faq') } : {}),
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
  return clean(node);
}

const DAYS: Record<string, string> = {
  monday: 'Monday',
  mon: 'Monday',
  tuesday: 'Tuesday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  wednesday: 'Wednesday',
  wed: 'Wednesday',
  thursday: 'Thursday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  friday: 'Friday',
  fri: 'Friday',
  saturday: 'Saturday',
  sat: 'Saturday',
  sunday: 'Sunday',
  sun: 'Sunday',
};

function schemaDay(day: string): string {
  const name = DAYS[day.trim().toLowerCase()] ?? day.trim();
  return `${SCHEMA_CONTEXT}/${name}`;
}

export function localBusiness(input: LocalBusinessInput): JsonLdNode {
  const node: JsonLdNode = {
    '@type': input.type ?? 'LocalBusiness',
    '@id': nodeId(input.url, 'localbusiness'),
    name: input.name,
    url: input.url,
    address: { '@type': 'PostalAddress', ...input.address },
  };
  if (input.description) node.description = input.description;
  if (input.telephone) node.telephone = input.telephone;
  if (input.image) node.image = imageList(input.image, input.url);
  if (input.priceRange) node.priceRange = input.priceRange;
  if (input.sameAs && input.sameAs.length > 0) node.sameAs = input.sameAs;
  if (input.areaServed) node.areaServed = input.areaServed;
  if (input.geo) {
    node.geo = {
      '@type': 'GeoCoordinates',
      latitude: input.geo.latitude,
      longitude: input.geo.longitude,
    };
  }
  if (input.openingHours && input.openingHours.length > 0) {
    node.openingHoursSpecification = input.openingHours.map((entry) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: entry.days.map(schemaDay),
      opens: entry.opens,
      closes: entry.closes,
    }));
  }
  return clean(node);
}

function isoDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

export function softwareApplication(input: SoftwareApplicationInput): JsonLdNode {
  const node: JsonLdNode = {
    '@type': input.type ?? 'SoftwareApplication',
    '@id': nodeId(input.url, 'software'),
    name: input.name,
    url: input.url,
    applicationCategory: input.applicationCategory,
    operatingSystem: input.operatingSystem,
  };
  if (input.description) node.description = input.description;
  if (input.image) node.image = imageList(input.image, input.url);
  if (input.screenshot) node.screenshot = imageList(input.screenshot, input.url);
  if (input.softwareVersion) node.softwareVersion = input.softwareVersion;
  if (input.featureList && input.featureList.length > 0) node.featureList = input.featureList;
  if (input.inLanguage) node.inLanguage = input.inLanguage;
  if (input.publisher) node.publisher = personOrOrganization(input.publisher);
  if (input.offers) node.offers = offer(input.offers, nodeId(input.url, 'offer'));
  if (input.aggregateRating) {
    node.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: input.aggregateRating.ratingValue,
      reviewCount: input.aggregateRating.reviewCount,
      ...(input.aggregateRating.bestRating ? { bestRating: input.aggregateRating.bestRating } : {}),
    };
  }
  return clean(node);
}

export function itemList(input: ItemListInput): JsonLdNode {
  const node: JsonLdNode = {
    '@type': input.type ?? 'ItemList',
    ...(input.url ? { '@id': nodeId(input.url, 'itemlist') } : {}),
    itemListElement: input.items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: item.url,
      ...(item.description ? { description: item.description } : {}),
    })),
  };
  if (input.name) node.name = input.name;
  if (input.url) node.url = input.url;
  if (input.itemListOrder) node.itemListOrder = `https://schema.org/${input.itemListOrder}`;
  return clean(node);
}

export function event(input: EventInput): JsonLdNode {
  const location: Record<string, unknown> = { '@type': 'Place', name: input.location.name };
  const address = addressNode(input.location.address);
  if (address) location.address = address;
  if (input.location.url) location.url = input.location.url;

  const node: JsonLdNode = {
    '@type': input.type ?? 'Event',
    ...(input.url ? { '@id': nodeId(input.url, 'event') } : {}),
    name: input.name,
    startDate: isoDate(input.startDate),
    location,
  };
  if (input.endDate) node.endDate = isoDate(input.endDate);
  if (input.description) node.description = input.description;
  if (input.url) node.url = input.url;
  if (input.image) node.image = imageList(input.image, input.url ?? '');
  if (input.eventStatus) node.eventStatus = `https://schema.org/${input.eventStatus}`;
  if (input.eventAttendanceMode) node.eventAttendanceMode = `https://schema.org/${input.eventAttendanceMode}`;
  if (input.performer && input.performer.length > 0) {
    node.performer = input.performer.map((person) => personOrOrganization(person));
  }
  if (input.organizer) node.organizer = personOrOrganization(input.organizer);
  if (input.offers) {
    const offers = Array.isArray(input.offers) ? input.offers : [input.offers];
    node.offers = offers.map((entry) => offer(entry, input.url ? nodeId(input.url, 'offer') : undefined));
  }
  return clean(node);
}

export function videoObject(input: VideoObjectInput): JsonLdNode {
  const base = input.url ?? input.contentUrl ?? input.embedUrl ?? '';
  const node: JsonLdNode = {
    '@type': 'VideoObject',
    ...(base ? { '@id': nodeId(base, 'video') } : {}),
    name: input.name,
    description: input.description,
    thumbnailUrl: imageList(input.thumbnailUrl, base),
    uploadDate: isoDate(input.uploadDate),
  };
  if (input.url) node.url = input.url;
  if (input.contentUrl) node.contentUrl = input.contentUrl;
  if (input.embedUrl) node.embedUrl = input.embedUrl;
  if (input.duration) node.duration = input.duration;
  if (input.expires) node.expires = isoDate(input.expires);
  if (input.regionsAllowed) node.regionsAllowed = input.regionsAllowed;
  if (input.isFamilyFriendly !== undefined) node.isFamilyFriendly = input.isFamilyFriendly;
  if (input.publisher) node.publisher = personOrOrganization(input.publisher);
  return clean(node);
}
