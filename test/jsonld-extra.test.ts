import { describe, expect, it } from 'vitest';
import { event, itemList, jsonLdGraph, organization, softwareApplication, videoObject } from '../src/jsonld/index.js';

describe('softwareApplication', () => {
  it('matches the expected node', () => {
    expect(
      softwareApplication({
        name: 'Harbor Lane Order',
        url: 'https://harborlane.example/app',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: 'Order coffee from the roastery.',
        screenshot: ['/images/app-1.png', 'https://cdn.example/app-2.png'],
        softwareVersion: '1.4.0',
        featureList: ['Order tracking', 'Subscriptions'],
        offers: { price: 0, priceCurrency: 'USD' },
        aggregateRating: { ratingValue: 4.6, reviewCount: 88, bestRating: 5 },
        publisher: { name: 'Harbor Lane Coffee', url: 'https://harborlane.example', logo: '/logo.png' },
        inLanguage: 'en-US',
      }),
    ).toMatchSnapshot();
  });

  it('keeps the required fields even when everything optional is missing', () => {
    const node = softwareApplication({
      name: 'A',
      url: 'https://a.example/app',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
    });
    expect(node['@type']).toBe('SoftwareApplication');
    expect(node.applicationCategory).toBe('BusinessApplication');
    expect(node).not.toHaveProperty('offers');
  });

  it('resolves screenshot paths against the app URL', () => {
    const node = softwareApplication({
      name: 'A',
      url: 'https://a.example/app',
      applicationCategory: 'GameApplication',
      operatingSystem: 'iOS',
      screenshot: '/shot.png',
    }) as Record<string, string[]>;
    expect(node.screenshot).toEqual(['https://a.example/shot.png']);
  });

  it('honours a more specific type', () => {
    const node = softwareApplication({
      name: 'A',
      url: 'https://a.example/app',
      applicationCategory: 'GameApplication',
      operatingSystem: 'Android',
      type: 'MobileApplication',
    });
    expect(node['@type']).toBe('MobileApplication');
  });
});

describe('itemList', () => {
  it('matches the expected node', () => {
    expect(
      itemList({
        name: 'Best sellers',
        url: 'https://harborlane.example/shop',
        itemListOrder: 'Descending',
        items: [
          { name: 'Ethiopia Guji', url: 'https://harborlane.example/shop/ethiopia-guji', description: 'Filter roast.' },
          { name: 'House blend', url: 'https://harborlane.example/shop/house-blend' },
        ],
      }),
    ).toMatchSnapshot();
  });

  it('numbers items from one and keeps the given order', () => {
    const node = itemList({ items: [{ name: 'A', url: '/a' }, { name: 'B', url: '/b' }] }) as Record<
      string,
      Array<{ position: number; name: string }>
    >;
    expect(node.itemListElement?.map((item) => [item.position, item.name])).toEqual([
      [1, 'A'],
      [2, 'B'],
    ]);
  });

  it('leaves out the optional identity fields when they are missing', () => {
    const node = itemList({ items: [{ name: 'A', url: '/a' }] });
    expect(node).not.toHaveProperty('name');
    expect(node).not.toHaveProperty('@id');
    expect(node).not.toHaveProperty('itemListOrder');
  });
});

describe('event', () => {
  it('matches the expected node', () => {
    expect(
      event({
        name: 'Cupping night',
        startDate: '2026-12-20T18:00:00-05:00',
        endDate: new Date('2026-12-20T20:00:00-05:00'),
        url: 'https://harborlane.example/events/cupping-night',
        description: 'Taste six lots side by side.',
        image: '/images/cupping.jpg',
        location: {
          name: 'Harbor Lane Roastery',
          address: { streetAddress: '12 Harbor Lane', addressLocality: 'Portsmouth', addressCountry: 'US' },
          url: 'https://harborlane.example/visit',
        },
        eventStatus: 'EventScheduled',
        eventAttendanceMode: 'OfflineEventAttendanceMode',
        offers: { price: 15, priceCurrency: 'usd', availability: 'InStock' },
        performer: [{ name: 'Dana Whitfield' }],
        organizer: { name: 'Harbor Lane Coffee', url: 'https://harborlane.example', logo: '/logo.png' },
      }),
    ).toMatchSnapshot();
  });

  it('needs only a name, a date and a place', () => {
    const node = event({ name: 'A', startDate: '2026-01-01', location: { name: 'Somewhere' } });
    expect(node['@type']).toBe('Event');
    expect(node.startDate).toBe('2026-01-01');
    expect(node).not.toHaveProperty('endDate');
    expect(node).not.toHaveProperty('@id');
  });

  it('maps status and attendance to schema.org URLs', () => {
    const node = event({
      name: 'A',
      startDate: '2026-01-01',
      location: { name: 'Somewhere' },
      eventStatus: 'EventCancelled',
      eventAttendanceMode: 'OnlineEventAttendanceMode',
    }) as Record<string, string>;
    expect(node.eventStatus).toBe('https://schema.org/EventCancelled');
    expect(node.eventAttendanceMode).toBe('https://schema.org/OnlineEventAttendanceMode');
  });

  it('accepts a list of offers', () => {
    const node = event({
      name: 'A',
      startDate: '2026-01-01',
      location: { name: 'Somewhere' },
      url: 'https://a.example/e',
      offers: [
        { price: 10, priceCurrency: 'EUR' },
        { price: 25, priceCurrency: 'EUR' },
      ],
    }) as Record<string, unknown[]>;
    expect(node.offers).toHaveLength(2);
  });
});

describe('videoObject', () => {
  it('matches the expected node', () => {
    expect(
      videoObject({
        name: 'How we roast a washed lot',
        description: 'Three minutes inside a roast.',
        thumbnailUrl: '/images/roast-thumb.jpg',
        uploadDate: '2026-11-20',
        url: 'https://harborlane.example/videos/roast',
        embedUrl: 'https://www.youtube.com/embed/abc123',
        contentUrl: 'https://cdn.example/roast.mp4',
        duration: 'PT3M12S',
        expires: '2027-11-20',
        regionsAllowed: 'US,CA',
        isFamilyFriendly: true,
        publisher: { name: 'Harbor Lane Coffee', url: 'https://harborlane.example', logo: '/logo.png' },
      }),
    ).toMatchSnapshot();
  });

  it('uses the content URL as the base when there is no page URL', () => {
    const node = videoObject({
      name: 'A',
      description: 'B',
      thumbnailUrl: ['/t.png'],
      uploadDate: '2026-01-01',
      contentUrl: 'https://cdn.example/v.mp4',
    });
    expect(node['@id']).toBe('https://cdn.example/v.mp4#video');
    expect(node.thumbnailUrl).toEqual(['https://cdn.example/t.png']);
  });

  it('works with only the required fields', () => {
    const node = videoObject({ name: 'A', description: 'B', thumbnailUrl: '/t.png', uploadDate: '2026-01-01' });
    expect(node).not.toHaveProperty('@id');
    expect(node).not.toHaveProperty('duration');
    expect(node).not.toHaveProperty('isFamilyFriendly');
  });

  it('keeps isFamilyFriendly false instead of dropping it', () => {
    const node = videoObject({
      name: 'A',
      description: 'B',
      thumbnailUrl: '/t.png',
      uploadDate: '2026-01-01',
      isFamilyFriendly: false,
    });
    expect(node.isFamilyFriendly).toBe(false);
  });
});

describe('graph with the new nodes', () => {
  it('combines an app, a list, an event and a video under one context', () => {
    const graph = jsonLdGraph([
      organization({ name: 'Harbor Lane Coffee', url: 'https://harborlane.example' }),
      softwareApplication({
        name: 'App',
        url: 'https://harborlane.example/app',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
      }),
      itemList({ url: 'https://harborlane.example/shop', items: [{ name: 'A', url: '/a' }] }),
      event({ name: 'E', startDate: '2026-01-01', location: { name: 'L' }, url: 'https://harborlane.example/e' }),
      videoObject({ name: 'V', description: 'D', thumbnailUrl: '/t.png', uploadDate: '2026-01-01' }),
    ]);
    expect(graph['@graph']).toHaveLength(5);
    expect(JSON.stringify(graph).match(/"@context"/g)).toHaveLength(1);
    const ids = graph['@graph'].map((node) => node['@id']).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
