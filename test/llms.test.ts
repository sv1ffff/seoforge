import { describe, expect, it } from 'vitest';
import { buildLlmsFullTxt, buildLlmsTxt, pagesFromRoutes } from '../src/llms.js';
import { routes, site } from './fixtures.js';

describe('buildLlmsTxt', () => {
  it('matches the expected document', () => {
    expect(
      buildLlmsTxt({
        site,
        routes,
        llms: { details: 'Prices are in USD. Wholesale enquiries go to the email above.' },
      }),
    ).toMatchSnapshot();
  });

  it('starts with a level-one heading and a summary blockquote', () => {
    const text = buildLlmsTxt({ site, routes });
    expect(text.startsWith('# Harbor Lane Coffee\n')).toBe(true);
    expect(text).toContain(`> ${site.description}`);
  });

  it('groups links by section, keeping the order they were given', () => {
    const text = buildLlmsTxt({ site, routes });
    expect(text).toContain('## Pages\n');
    expect(text).toContain('## Shop\n');
    expect(text.indexOf('## Pages')).toBeLessThan(text.indexOf('## Shop'));
  });

  it('leaves out pages with no title unless asked', () => {
    const quiet = buildLlmsTxt({ site, routes: [{ url: '/a' }] });
    expect(quiet).not.toContain('/a');
    const loud = buildLlmsTxt({ site, routes: [{ url: '/a' }], llms: { includeUntitled: true } });
    expect(loud).toContain('- [/a](https://harborlane.example/a)');
  });

  it('leaves out excluded routes', () => {
    expect(buildLlmsTxt({ site, routes })).not.toContain('draft-launch');
  });

  it('collapses multi-line descriptions onto one line', () => {
    const text = buildLlmsTxt({
      site,
      routes: [{ url: '/a', title: 'A', description: 'first line\nsecond line' }],
    });
    expect(text).toContain('first line second line');
  });

  it('escapes brackets in a title so the link still parses', () => {
    const text = buildLlmsTxt({ site, routes: [{ url: '/a', title: 'Coffee [2026]' }] });
    expect(text).toContain('- [Coffee \\[2026\\]](https://harborlane.example/a)');
  });

  it('accepts explicit sections instead of routes', () => {
    const text = buildLlmsTxt({
      site,
      llms: {
        sections: [
          { name: 'Docs', pages: [{ title: 'Install', url: '/docs/install', description: 'Two commands.' }] },
        ],
      },
    });
    expect(text).toContain('## Docs');
    expect(text).toContain('- [Install](https://harborlane.example/docs/install): Two commands.');
  });
});

describe('buildLlmsFullTxt', () => {
  it('matches the expected document', () => {
    expect(
      buildLlmsFullTxt({
        site,
        routes,
        llms: { details: 'Prices are in USD. Wholesale enquiries go to the email above.' },
      }),
    ).toMatchSnapshot();
  });

  it('inlines page content and the last update date', () => {
    const text = buildLlmsFullTxt({ site, routes });
    expect(text).toContain('Last updated: 2026-11-02');
    expect(text).toContain('Harbor Lane started in a garage in 2019');
  });

  it('falls back to the description when there is no content', () => {
    const text = buildLlmsFullTxt({ site, routes: [{ url: '/visit', title: 'Visit', description: 'Hours and parking.' }] });
    expect(text).toContain('Hours and parking.');
  });
});

describe('pagesFromRoutes', () => {
  it('resolves URLs and carries dates through', () => {
    const pages = pagesFromRoutes(site, routes);
    const shop = pages.find((page) => page.title === 'Shop coffee');
    expect(shop?.url).toBe('https://harborlane.example/shop');
    expect(shop?.lastUpdated).toBe('2026-12-17T09:30:00Z');
    expect(pages).toHaveLength(6);
  });
});
