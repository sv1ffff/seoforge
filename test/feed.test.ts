import { describe, expect, it } from 'vitest';
import { buildAtomFeed, buildRssFeed, itemsFromRoutes, rfc822Date } from '../src/feed.js';
import { routes, site } from './fixtures.js';

const feedOptions = {
  site,
  routes,
  feedUrl: '/feed.xml',
  author: { name: 'Dana Whitfield', email: 'dana@harborlane.example' },
  copyright: '2026 Harbor Lane Coffee',
};

describe('itemsFromRoutes', () => {
  it('turns routes into items and resolves URLs', () => {
    const items = itemsFromRoutes(site, routes);
    expect(items).toHaveLength(6);
    expect(items[0]?.url).toBe('https://harborlane.example/');
    expect(items[0]?.published).toBe('2026-12-18');
  });

  it('skips excluded routes and routes with no title', () => {
    const items = itemsFromRoutes(site, [...routes, { url: '/untitled', lastmod: '2026-12-01' }]);
    expect(items.map((item) => item.title)).not.toContain('Draft');
    expect(items).toHaveLength(6);
  });

  it('carries content through for the full-text feed', () => {
    const items = itemsFromRoutes(site, routes);
    expect(items.find((item) => item.title === 'About the roastery')?.content).toContain('garage in 2019');
  });
});

describe('buildRssFeed', () => {
  it('matches the expected document', () => {
    expect(buildRssFeed(feedOptions)).toMatchSnapshot();
  });

  it('sorts newest first', () => {
    const xml = buildRssFeed(feedOptions);
    const firstTitle = /<item>\s*<title>([^<]+)<\/title>/.exec(xml)?.[1];
    expect(firstTitle).toBe('Harbor Lane Coffee');
  });

  it('limits the number of items', () => {
    const xml = buildRssFeed({ ...feedOptions, limit: 2 });
    expect(xml.match(/<item>/g)).toHaveLength(2);
  });

  it('drops undated items unless told otherwise', () => {
    const items = [
      { title: 'Dated', url: '/a', published: '2026-12-01' },
      { title: 'Undated', url: '/b' },
    ];
    expect(buildRssFeed({ site, items }).match(/<item>/g)).toHaveLength(1);
    expect(buildRssFeed({ site, items, requireDate: false }).match(/<item>/g)).toHaveLength(2);
  });

  it('writes RFC 822 dates', () => {
    const xml = buildRssFeed(feedOptions);
    expect(xml).toContain('<pubDate>Thu, 17 Dec 2026 09:30:00 GMT</pubDate>');
  });

  it('escapes markup in titles and descriptions', () => {
    const xml = buildRssFeed({
      site,
      items: [{ title: 'Beans & "Brews"', url: '/a', description: '<b>bold</b>', published: '2026-12-01' }],
    });
    expect(xml).toContain('<title>Beans &amp; &quot;Brews&quot;</title>');
    expect(xml).toContain('&lt;b&gt;bold&lt;/b&gt;');
  });

  it('adds the Atom self link only when a feed URL is known', () => {
    expect(buildRssFeed(feedOptions)).toContain('rel="self" type="application/rss+xml"');
    expect(buildRssFeed({ site, routes })).not.toContain('rel="self"');
  });

  it('uses the item id for the guid when one is given', () => {
    const xml = buildRssFeed({ site, items: [{ title: 'A', url: '/a', id: 'post-1', published: '2026-12-01' }] });
    expect(xml).toContain('<guid isPermaLink="false">post-1</guid>');
  });

  it('includes categories and the full body', () => {
    const xml = buildRssFeed({
      site,
      items: [
        { title: 'A', url: '/a', content: '<p>Hello</p>', categories: ['coffee', 'roasting'], published: '2026-12-01' },
      ],
    });
    expect(xml).toContain('<category>coffee</category>');
    expect(xml).toContain('<content:encoded>&lt;p&gt;Hello&lt;/p&gt;</content:encoded>');
  });
});

describe('buildAtomFeed', () => {
  it('matches the expected document', () => {
    expect(buildAtomFeed(feedOptions)).toMatchSnapshot();
  });

  it('falls back to /feed.xml and the epoch when there is nothing dated', () => {
    const xml = buildAtomFeed({ site, routes: [] });
    expect(xml).toContain('<id>https://harborlane.example/feed.xml</id>');
    expect(xml).toContain('<updated>1970-01-01T00:00:00.000Z</updated>');
  });

  it('includes the author block when one is given', () => {
    const xml = buildAtomFeed(feedOptions);
    expect(xml).toContain('<name>Dana Whitfield</name>');
    expect(xml).toContain('<email>dana@harborlane.example</email>');
  });

  it('writes an entry per item with an alternate link', () => {
    const xml = buildAtomFeed(feedOptions);
    expect(xml.match(/<entry>/g)).toHaveLength(6);
    expect(xml).toContain('<link rel="alternate" type="text/html" href="https://harborlane.example/shop" />');
  });

  it('uses the item date for updated and published', () => {
    const xml = buildAtomFeed({
      site,
      items: [{ title: 'A', url: '/a', published: '2026-12-01', updated: '2026-12-02' }],
    });
    expect(xml).toContain('<updated>2026-12-02</updated>');
    expect(xml).toContain('<published>2026-12-01</published>');
  });

  it('omits the subtitle when there is no description anywhere', () => {
    const xml = buildAtomFeed({ site: { name: 'A', url: 'https://a.example' }, items: [] });
    expect(xml).not.toContain('<subtitle>');
    expect(xml).not.toContain('<lang>');
  });

  it('adds a lang tag from the site locale', () => {
    expect(buildAtomFeed(feedOptions)).toContain('<lang>en-US</lang>');
  });
});

describe('rfc822Date', () => {
  it('formats dates and rejects junk', () => {
    expect(rfc822Date('2026-12-18T07:30:00Z')).toBe('Fri, 18 Dec 2026 07:30:00 GMT');
    expect(rfc822Date(new Date('2026-01-02T00:00:00Z'))).toBe('Fri, 02 Jan 2026 00:00:00 GMT');
    expect(rfc822Date('not a date')).toBeUndefined();
    expect(rfc822Date(undefined)).toBeUndefined();
  });
});
