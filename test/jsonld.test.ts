import { describe, expect, it } from 'vitest';
import {
  article,
  breadcrumbList,
  faqPage,
  jsonLdGraph,
  localBusiness,
  nodeId,
  offer,
  organization,
  personOrOrganization,
  product,
  serializeJsonLd,
  webSite,
} from '../src/jsonld/index.js';
import { site } from './fixtures.js';

const orgInput = {
  name: site.name,
  url: site.url,
  logo: `${site.url}/images/logo.png`,
  email: site.email,
  telephone: site.phone,
  address: site.address,
  sameAs: site.sameAs,
  founders: [{ name: 'Dana Whitfield' }],
};

describe('organization', () => {
  it('matches the expected node', () => {
    expect(organization(orgInput)).toMatchSnapshot();
  });

  it('drops empty fields instead of emitting nulls', () => {
    const node = organization({ name: 'Acme', url: 'https://acme.example', description: '' });
    expect(node).not.toHaveProperty('description');
    expect(JSON.stringify(node)).not.toContain('null');
  });

  it('uses a stable @id built from the site URL', () => {
    expect(organization(orgInput)['@id']).toBe('https://harborlane.example#organization');
  });
});

describe('webSite', () => {
  it('matches the expected node', () => {
    expect(
      webSite({
        name: site.name,
        url: site.url,
        description: site.description,
        inLanguage: 'en-US',
        searchUrlTemplate: 'https://harborlane.example/search?q={search_term_string}',
      }),
    ).toMatchSnapshot();
  });

  it('omits the search action when there is no search page', () => {
    expect(webSite({ name: 'A', url: 'https://a.example' })).not.toHaveProperty('potentialAction');
  });
});

describe('article', () => {
  it('matches the expected node', () => {
    expect(
      article({
        headline: 'How we roast a washed Ethiopian lot',
        url: 'https://harborlane.example/blog/washed-ethiopian',
        datePublished: '2026-11-20',
        dateModified: '2026-12-02T10:00:00Z',
        author: { name: 'Dana Whitfield', url: 'https://harborlane.example/about' },
        publisher: orgInput,
        image: ['https://harborlane.example/images/roast.jpg'],
        keywords: ['roasting', 'ethiopia'],
      }),
    ).toMatchSnapshot();
  });

  it('defaults dateModified to datePublished', () => {
    const node = article({
      headline: 'A',
      url: 'https://a.example/a',
      datePublished: '2026-01-01',
      author: { name: 'Sam' },
      publisher: orgInput,
    });
    expect(node.dateModified).toBe('2026-01-01');
  });

  it('links the author as a Person and the publisher as an Organization', () => {
    const node = article({
      headline: 'A',
      url: 'https://a.example/a',
      datePublished: '2026-01-01',
      author: { name: 'Sam Reed', url: 'https://a.example/sam' },
      publisher: orgInput,
    }) as Record<string, { '@type': string }>;
    expect(node.author?.['@type']).toBe('Person');
    expect(node.publisher?.['@type']).toBe('Organization');
  });
});

describe('product and offer', () => {
  it('matches the expected node', () => {
    expect(
      product({
        name: 'Ethiopia Guji',
        url: 'https://harborlane.example/shop/ethiopia-guji',
        description: 'Washed heirloom lots from Guji, roasted for filter.',
        image: ['https://harborlane.example/images/guji.jpg'],
        sku: 'HL-GUJI-250',
        brand: 'Harbor Lane',
        offers: {
          price: 18.5,
          priceCurrency: 'usd',
          availability: 'InStock',
          url: 'https://harborlane.example/shop/ethiopia-guji',
        },
        aggregateRating: { ratingValue: 4.8, reviewCount: 42 },
      }),
    ).toMatchSnapshot();
  });

  it('formats price and currency the way merchants expect', () => {
    const node = offer({ price: 18.5, priceCurrency: 'usd' });
    expect(node.price).toBe('18.50');
    expect(node.priceCurrency).toBe('USD');
    expect(node.availability).toBeUndefined();
  });

  it('maps availability to the schema.org URL', () => {
    const node = offer({ price: 1, priceCurrency: 'EUR', availability: 'OutOfStock' });
    expect(node.availability).toBe('https://schema.org/OutOfStock');
  });
});

describe('breadcrumbList and faqPage', () => {
  it('numbers breadcrumb items from one', () => {
    const node = breadcrumbList([
      { name: 'Home', url: 'https://harborlane.example/' },
      { name: 'Shop', url: 'https://harborlane.example/shop' },
    ]) as Record<string, Array<{ position: number }>>;
    expect(node.itemListElement?.map((item) => item.position)).toEqual([1, 2]);
  });

  it('matches the expected FAQ node', () => {
    expect(
      faqPage(
        [
          { question: 'Do you ship internationally?', answer: 'Not yet, only within the US.' },
          { question: 'How fresh is the coffee?', answer: 'It ships within two days of roasting.' },
        ],
        { url: 'https://harborlane.example/faq' },
      ),
    ).toMatchSnapshot();
  });
});

describe('localBusiness', () => {
  it('matches the expected node', () => {
    expect(
      localBusiness({
        name: 'Harbor Lane Coffee',
        url: 'https://harborlane.example',
        address: site.address ?? {},
        telephone: site.phone,
        priceRange: '$$',
        geo: { latitude: 43.0718, longitude: -70.7626 },
        openingHours: [{ days: ['mon', 'tue', 'wed'], opens: '07:00', closes: '17:00' }],
        type: 'CafeOrCoffeeShop',
      }),
    ).toMatchSnapshot();
  });

  it('expands day abbreviations into schema.org URLs', () => {
    const node = localBusiness({
      name: 'A',
      url: 'https://a.example',
      address: { addressLocality: 'Portsmouth' },
      openingHours: [{ days: ['sat', 'sun'], opens: '08:00', closes: '14:00' }],
    }) as Record<string, Array<{ dayOfWeek: string[] }>>;
    expect(node.openingHoursSpecification?.[0]?.dayOfWeek).toEqual([
      'https://schema.org/Saturday',
      'https://schema.org/Sunday',
    ]);
  });
});

describe('jsonLdGraph', () => {
  it('keeps one @context and one @graph', () => {
    const graph = jsonLdGraph([organization(orgInput), webSite({ name: site.name, url: site.url })]);
    expect(graph['@context']).toBe('https://schema.org');
    expect(graph['@graph']).toHaveLength(2);
    expect(JSON.stringify(graph).match(/"@context"/g)).toHaveLength(1);
  });

  it('merges nodes that share an @id instead of repeating them', () => {
    const base = organization(orgInput);
    const graph = jsonLdGraph([
      base,
      { '@type': 'OnlineStore', '@id': base['@id'] as string, name: 'Harbor Lane' },
    ]);
    expect(graph['@graph']).toHaveLength(1);
    expect(graph['@graph'][0]?.['@type']).toEqual(['Organization', 'OnlineStore']);
  });

  it('keeps anonymous nodes and skips empty input', () => {
    const graph = jsonLdGraph([
      undefined,
      null,
      faqPage([{ question: 'Q', answer: 'A' }]),
      organization(orgInput),
    ]);
    expect(graph['@graph']).toHaveLength(2);
  });

  it('strips a nested @context', () => {
    const graph = jsonLdGraph([
      { '@type': 'Thing', '@context': 'https://schema.org', '@id': 'https://a.example#thing' } as never,
    ]);
    expect(graph['@graph'][0]).not.toHaveProperty('@context');
  });
});

describe('serializeJsonLd', () => {
  it('cannot break out of the script tag', () => {
    const json = serializeJsonLd({ '@type': 'Thing', name: '</script><script>alert(1)</script>' });
    expect(json).not.toContain('</script>');
    expect(json).toContain('\\u003c/script');
  });

  it('round-trips through JSON.parse', () => {
    const node = faqPage([{ question: 'Q', answer: 'A' }]);
    expect(JSON.parse(serializeJsonLd(node))).toEqual(node);
  });
});

describe('nodeId and personOrOrganization', () => {
  it('builds ids without doubling slashes or hashes', () => {
    expect(nodeId('https://a.example/page/', 'article')).toBe('https://a.example/page#article');
    expect(nodeId('https://a.example/page#top', 'article')).toBe('https://a.example/page#article');
  });

  it('treats a plain name and url as a Person', () => {
    expect(personOrOrganization({ name: 'Sam', url: 'https://a.example/sam' })['@type']).toBe('Person');
  });

  it('treats an input with company fields as an Organization', () => {
    expect(personOrOrganization({ name: 'Acme', url: 'https://acme.example', logo: '/l.png' })['@type']).toBe(
      'Organization',
    );
  });
});
