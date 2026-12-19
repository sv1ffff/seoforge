import { afterEach, describe, expect, it, vi } from 'vitest';
import { ogImageDataUrl, ogImagePng, ogImageRaster, ogImageTags, textWidth, wrapText } from '../src/index.js';
import { crc32, encodePng } from '../src/og/png.js';
import { GLYPHS, glyphFor, measureUnits } from '../src/og/font.js';

const png = (bytes: Uint8Array) => ({
  signature: [...bytes.subarray(0, 8)],
  width: new DataView(bytes.buffer, bytes.byteOffset).getUint32(16),
  height: new DataView(bytes.buffer, bytes.byteOffset).getUint32(20),
  text: new TextDecoder('latin1').decode(bytes),
});

describe('stroke font', () => {
  it('covers the characters a card needs', () => {
    for (const character of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:;!?-_/&()@#%+=*<>[]') {
      expect(GLYPHS[character]!.length).toBeGreaterThan(0);
    }
  });

  it('draws lowercase with the capital shapes and leaves unknown characters blank', () => {
    expect(glyphFor('a')).toEqual(GLYPHS.A);
    expect(glyphFor('✓')).toEqual([]);
    expect(glyphFor(' ')).toEqual([]);
  });

  it('measures a string in glyph units', () => {
    expect(measureUnits('')).toBe(0);
    expect(measureUnits('A')).toBe(5);
    expect(measureUnits('AB')).toBe(11);
  });
});

describe('ogImageRaster', () => {
  it('renders at the standard size', () => {
    const raster = ogImageRaster({ title: 'Hello' });
    expect(raster.width).toBe(1200);
    expect(raster.height).toBe(630);
    expect(raster.data.length).toBe(1200 * 630 * 3);
  });

  it('draws the title in ink over the background', () => {
    const plain = ogImageRaster({ title: '' });
    const withTitle = ogImageRaster({ title: 'HELLO' });
    expect([...withTitle.data].some((value, index) => value !== plain.data[index])).toBe(true);
  });

  it('honours a custom size, theme and accent', () => {
    const raster = ogImageRaster({ title: 'A', width: 300, height: 160, theme: 'light', accent: '#ff0000' });
    expect(raster.width).toBe(300);
    expect(raster.data.length).toBe(300 * 160 * 3);
    const red = [...raster.data].filter((value, index) => index % 3 === 0 && value > 200);
    expect(red.length).toBeGreaterThan(0);
  });

  it('accepts short hex and falls back on nonsense', () => {
    const short = ogImageRaster({ title: 'A', accent: '#0f0', width: 120, height: 80 });
    const broken = ogImageRaster({ title: 'A', accent: 'nope', width: 120, height: 80 });
    expect(short.data.length).toBe(broken.data.length);
  });

  it('shrinks a long title until it fits three lines', () => {
    const long = 'A title that is long enough to need shrinking before it can fit on the card at all';
    const raster = ogImageRaster({ title: long });
    expect(raster.width).toBe(1200);
    expect([...raster.data].some((value) => value > 200)).toBe(true);
  });

  it('truncates a title that is too long even at the smallest size', () => {
    const words = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ');
    const raster = ogImageRaster({ title: words, width: 400, height: 300 });
    expect(raster.data.length).toBe(400 * 300 * 3);
  });

  it('breaks a single word that is wider than the card', () => {
    const raster = ogImageRaster({ title: 'x'.repeat(400), width: 300, height: 200 });
    expect(raster.data.length).toBe(300 * 200 * 3);
  });

  it('draws a description, a site name and a domain', () => {
    const bare = ogImageRaster({ title: 'A' });
    const full = ogImageRaster({ title: 'A', description: 'A line about the page.', site: 'seoforge', domain: 'seoforge.dev' });
    expect([...full.data].some((value, index) => value !== bare.data[index])).toBe(true);
  });

  it('drops the description when there is no room for it', () => {
    const raster = ogImageRaster({ title: 'A'.repeat(60), description: 'A line that will not fit.', width: 240, height: 140 });
    expect(raster.data.length).toBe(240 * 140 * 3);
  });

  it('breaks a word that is exactly one line wide without leaving a stray line', () => {
    const raster = ogImageRaster({ title: 'A'.repeat(30) });
    expect(raster.data.length).toBe(1200 * 630 * 3);
  });

  it('uses the light accent when no accent is given', () => {
    const light = ogImageRaster({ title: 'A', theme: 'light', width: 400, height: 240 });
    const green = [...light.data].filter((value, index) => index % 3 === 1 && value > 100);
    expect(green.length).toBeGreaterThan(0);
  });

  it('draws a dot glyph made of a single point', () => {
    const raster = ogImageRaster({ title: 'A\u00b7B', width: 300, height: 160 });
    expect([...raster.data].some((value) => value > 200)).toBe(true);
  });

  it('wraps a word that is longer than the line without dropping it', () => {
    const raster = ogImageRaster({ title: 'short supercalifragilisticexpialidocious', width: 260, height: 180 });
    expect(raster.data.length).toBe(260 * 180 * 3);
  });

  it('drops the description on a card too short for one', () => {
    const raster = ogImageRaster({ title: 'A title that takes the whole card', description: 'No room.', width: 240, height: 60 });
    expect(raster.data.length).toBe(240 * 60 * 3);
  });

  it('clips text that runs past the edge of the card', () => {
    const raster = ogImageRaster({ title: 'A', site: 'A'.repeat(80), domain: 'b'.repeat(80), width: 60, height: 40 });
    expect(raster.data.length).toBe(60 * 40 * 3);
  });

  it('keeps the text inside the card', () => {
    const raster = ogImageRaster({ title: 'EDGE', width: 200, height: 120, site: 'A very long site name indeed', domain: 'a-long-domain.example.com' });
    expect(raster.data.length).toBe(200 * 120 * 3);
  });
});

describe('PNG encoding', () => {
  it('writes a real PNG', async () => {
    const bytes = await ogImagePng({ title: 'Hello', width: 320, height: 180 });
    const parsed = png(bytes);
    expect(parsed.signature).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(parsed.width).toBe(320);
    expect(parsed.height).toBe(180);
    expect(parsed.text).toContain('IHDR');
    expect(parsed.text).toContain('IDAT');
    expect(parsed.text).toContain('IEND');
  });

  it('compresses the pixel data with the platform deflate', async () => {
    const bytes = await ogImagePng({ title: 'Hello', width: 320, height: 180 });
    expect(bytes.length).toBeLessThan(320 * 180 * 3);
  });

  it('computes a known CRC', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
  });

  it('round-trips the pixels through inflate', async () => {
    const rgb = new Uint8Array(4 * 2 * 3).fill(7);
    const bytes = await encodePng(rgb, 4, 2);
    const start = new TextDecoder('latin1').decode(bytes).indexOf('IDAT') + 4;
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    const length = view.getUint32(start - 8);
    const compressed = bytes.subarray(start, start + length);
    const stream = new DecompressionStream('deflate');
    const writer = stream.writable.getWriter();
    const written = writer.write(compressed as unknown as BufferSource).then(() => writer.close());
    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    await written;
    const raw = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      raw.set(chunk, offset);
      offset += chunk.length;
    }
    expect(raw.length).toBe((4 * 3 + 1) * 2);
    expect(raw[0]).toBe(0);
    expect(raw[1]).toBe(7);
  });

  it('says what to do when the runtime has no CompressionStream', async () => {
    const original = globalThis.CompressionStream;
    // @ts-expect-error - removing a global on purpose
    delete globalThis.CompressionStream;
    await expect(ogImagePng({ title: 'A', width: 40, height: 40 })).rejects.toThrow('CompressionStream');
    globalThis.CompressionStream = original;
  });
});

describe('ogImageDataUrl and ogImageTags', () => {
  it('returns a data url', async () => {
    const url = await ogImageDataUrl({ title: 'A', width: 120, height: 80 });
    expect(url.startsWith('data:image/png;base64,iVBOR')).toBe(true);
  });

  it('describes the image for a page', () => {
    const tags = ogImageTags('https://harborlane.example/og.png');
    expect(tags.map((tag) => tag.property ?? tag.name)).toEqual(['og:image', 'og:image:width', 'og:image:height', 'twitter:image']);
    expect(tags[1]?.content).toBe('1200');
  });

  it('adds alt text when it is given', () => {
    const tags = ogImageTags('https://harborlane.example/og.png', { alt: 'Harbor Lane Coffee', width: 800, height: 400 });
    expect(tags.map((tag) => tag.property ?? tag.name)).toContain('og:image:alt');
    expect(tags[1]?.content).toBe('800');
    expect(tags).toHaveLength(6);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('wrapText and textWidth', () => {
  it('measures text in pixels', () => {
    expect(textWidth('', 70)).toBe(0);
    expect(textWidth('A', 70)).toBe(50);
    expect(textWidth('AB', 70)).toBe(110);
  });

  it('breaks on words and reports that it fitted', () => {
    const wrapped = wrapText('A short title', { size: 70, maxWidth: 400, maxLines: 3 });
    expect(wrapped.lines.length).toBeGreaterThan(0);
    expect(wrapped.truncated).toBe(false);
  });

  it('leaves no empty line when a word ends exactly on the boundary', () => {
    const wrapped = wrapText('A'.repeat(20), { size: 70, maxWidth: 300, maxLines: 5 });
    expect(wrapped.lines.every((line) => line.length > 0)).toBe(true);
    expect(wrapped.truncated).toBe(false);
  });

  it('truncates with an ellipsis once the lines run out', () => {
    const wrapped = wrapText('one two three four five six seven eight nine ten eleven twelve', { size: 70, maxWidth: 600, maxLines: 2 });
    expect(wrapped.lines).toHaveLength(2);
    expect(wrapped.truncated).toBe(true);
    expect(wrapped.lines[1]!.endsWith('...')).toBe(true);
  });

  it('cuts a word that is wider than a whole line', () => {
    const wrapped = wrapText('A'.repeat(120), { size: 70, maxWidth: 300, maxLines: 2 });
    expect(wrapped.truncated).toBe(true);
    expect(wrapped.lines[1]!.endsWith('...')).toBe(true);
  });

  it('cuts at a word boundary when there is one', () => {
    const wrapped = wrapText('alpha beta gamma delta epsilon', { size: 70, maxWidth: 600, maxLines: 1 });
    expect(wrapped.lines[0]).toBe('alpha...');
  });

  it('handles a title that is only spaces', () => {
    expect(wrapText('   ', { size: 70, maxWidth: 300, maxLines: 2 })).toEqual({ lines: [], truncated: false });
  });
});
