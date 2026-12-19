import { describe, expect, it } from 'vitest';
import { escapeHtml, escapeXml, renderXml } from '../src/xml.js';

describe('escapeXml', () => {
  it('escapes the five XML entities', () => {
    expect(escapeXml('Tom & Jerry <b>"quoted"</b> it\'s')).toBe(
      'Tom &amp; Jerry &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; it&apos;s',
    );
  });

  it('does not double-escape already escaped text', () => {
    expect(escapeXml('a &amp; b')).toBe('a &amp;amp; b');
  });

  it('drops control characters that make XML unparseable', () => {
    expect(escapeXml('before\u0000after\u0008')).toBe('beforeafter');
  });

  it('keeps tabs, newlines and unicode', () => {
    const value = 'قهوة\tمحمصة\n☕';
    expect(escapeXml(value)).toBe(value);
  });

  it('escapes ampersands in URLs, which is the common sitemap break', () => {
    expect(escapeXml('https://example.com/?a=1&b=2')).toBe('https://example.com/?a=1&amp;b=2');
  });
});

describe('escapeHtml', () => {
  it('flattens newlines so an attribute stays on one line', () => {
    expect(escapeHtml('line one\nline two')).toBe('line one line two');
  });
});

describe('renderXml', () => {
  it('renders attributes, text and nesting with indentation', () => {
    const xml = renderXml([
      {
        name: 'url',
        children: [
          { name: 'loc', text: 'https://example.com/a?x=1&y=2' },
          { name: 'image:image', children: [{ name: 'image:loc', text: 'https://example.com/a.jpg' }] },
        ],
      },
    ]);
    expect(xml).toBe(
      [
        '<url>',
        '  <loc>https://example.com/a?x=1&amp;y=2</loc>',
        '  <image:image>',
        '    <image:loc>https://example.com/a.jpg</image:loc>',
        '  </image:image>',
        '</url>',
        '',
      ].join('\n'),
    );
  });

  it('emits self-closing tags for empty elements', () => {
    expect(renderXml([{ name: 'lastmod' }], false)).toBe('<lastmod/>');
  });
});
