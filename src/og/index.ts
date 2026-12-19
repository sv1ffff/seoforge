import type { MetaTag } from '../types.js';
import { GLYPH_ADVANCE, GLYPH_HEIGHT, GLYPH_WIDTH, glyphFor } from './font.js';
import { encodePng } from './png.js';

export type OgTheme = 'dark' | 'light';

export interface OgImageOptions {
  /** Headline. Drawn in capitals, wrapped, up to three lines. */
  title: string;
  description?: string;
  /** Site name, bottom left. */
  site?: string;
  /** Domain or handle, bottom right. Defaults to the host of `site.url`. */
  domain?: string;
  theme?: OgTheme;
  /** Hex accent, used for the rule under the title and the badge. */
  accent?: string;
  width?: number;
  height?: number;
}

export interface Raster {
  width: number;
  height: number;
  /** RGB, three bytes per pixel. */
  data: Uint8Array;
}

const DEFAULT_WIDTH = 1200;
const DEFAULT_HEIGHT = 630;

const PALETTE: Record<OgTheme, { from: string; to: string; ink: string; muted: string }> = {
  dark: { from: '#0d1117', to: '#1b2733', ink: '#f4f6f8', muted: '#9aa7b4' },
  light: { from: '#fbfaf7', to: '#e9e4da', ink: '#15181d', muted: '#5d6470' },
};

function parseHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '').trim();
  const full = value.length === 3 ? value.split('').map((part) => `${part}${part}`).join('') : value;
  const number = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(number)) return [0, 0, 0];
  return [(number >> 16) & 0xff, (number >> 8) & 0xff, number & 0xff];
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function fillGradient(raster: Raster, from: string, to: string): void {
  const top = parseHex(from);
  const bottom = parseHex(to);
  for (let y = 0; y < raster.height; y += 1) {
    const color = mix(top, bottom, y / Math.max(1, raster.height - 1));
    for (let x = 0; x < raster.width; x += 1) {
      const offset = (y * raster.width + x) * 3;
      raster.data[offset] = Math.round(color[0]);
      raster.data[offset + 1] = Math.round(color[1]);
      raster.data[offset + 2] = Math.round(color[2]);
    }
  }
}

/** Blends one pixel, with `alpha` between 0 and 1. */
function blend(raster: Raster, x: number, y: number, color: [number, number, number], alpha: number): void {
  if (x < 0 || y < 0 || x >= raster.width || y >= raster.height) return;
  const offset = (y * raster.width + x) * 3;
  raster.data[offset] = Math.round(raster.data[offset]! + (color[0] - raster.data[offset]!) * alpha);
  raster.data[offset + 1] = Math.round(raster.data[offset + 1]! + (color[1] - raster.data[offset + 1]!) * alpha);
  raster.data[offset + 2] = Math.round(raster.data[offset + 2]! + (color[2] - raster.data[offset + 2]!) * alpha);
}

/** A round dot, for a glyph made of a single point. */
function drawDot(raster: Raster, x: number, y: number, radius: number, color: [number, number, number]): void {
  for (let row = Math.floor(y - radius - 1); row <= Math.ceil(y + radius + 1); row += 1) {
    for (let column = Math.floor(x - radius - 1); column <= Math.ceil(x + radius + 1); column += 1) {
      blend(raster, column, row, color, Math.max(0, Math.min(1, radius - Math.hypot(column + 0.5 - x, row + 0.5 - y) + 0.5)));
    }
  }
}

/** Draws a line with round caps, anti-aliased from the distance to the segment. */
function drawLine(raster: Raster, x1: number, y1: number, x2: number, y2: number, width: number, color: [number, number, number]): void {
  const radius = width / 2;
  const minX = Math.floor(Math.min(x1, x2) - radius - 1);
  const maxX = Math.ceil(Math.max(x1, x2) + radius + 1);
  const minY = Math.floor(Math.min(y1, y2) - radius - 1);
  const maxY = Math.ceil(Math.max(y1, y2) + radius + 1);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared === 0) {
    drawDot(raster, x1, y1, radius, color);
    return;
  }

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
      const distance = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      blend(raster, x, y, color, Math.max(0, Math.min(1, radius - distance + 0.5)));
    }
  }
}

function drawRect(raster: Raster, x: number, y: number, width: number, height: number, color: [number, number, number]): void {
  for (let row = Math.floor(y); row < Math.ceil(y + height); row += 1) {
    for (let column = Math.floor(x); column < Math.ceil(x + width); column += 1) {
      blend(raster, column, row, color, 1);
    }
  }
}

/** Width of a line of text in pixels at a given cap height. */
export function textWidth(text: string, size: number): number {
  if (text.length === 0) return 0;
  const scale = size / GLYPH_HEIGHT;
  return (text.length * GLYPH_ADVANCE - (GLYPH_ADVANCE - GLYPH_WIDTH)) * scale;
}

function drawText(raster: Raster, text: string, x: number, y: number, size: number, color: [number, number, number], weight: number): void {
  const scale = size / GLYPH_HEIGHT;
  let cursor = x;

  for (const character of text) {
    const strokes = glyphFor(character);
    for (const line of strokes) {
      for (let index = 1; index < line.length; index += 1) {
        const [ax, ay] = line[index - 1]!;
        const [bx, by] = line[index]!;
        drawLine(raster, cursor + ax * scale, y + ay * scale, cursor + bx * scale, y + by * scale, weight, color);
      }
    }
    cursor += GLYPH_ADVANCE * scale;
  }
}

interface Wrapped {
  lines: string[];
  truncated: boolean;
}

function ellipsis(lines: string[], perLine: number): string[] {
  const out = [...lines];
  const last = out.length - 1;
  const cut = out[last]!.slice(0, Math.max(1, perLine - 3)).replace(/[,;:.\s]+$/, '');
  const space = cut.lastIndexOf(' ');
  out[last] = `${space > 0 ? cut.slice(0, space) : cut}...`;
  return out;
}

/**
 * How a line of text will be broken on the card: at most `maxLines` lines,
 * with `...` when it does not fit. Handy for checking a headline before a build.
 */
export function wrapText(text: string, options: { size: number; maxWidth: number; maxLines: number }): Wrapped {
  return wrap(text, options.size, options.maxWidth, options.maxLines);
}

function wrap(text: string, size: number, maxWidth: number, maxLines: number): Wrapped {
  const limit = Math.max(1, maxLines);
  const scale = size / GLYPH_HEIGHT;
  const perLine = Math.max(1, Math.floor((maxWidth / scale + (GLYPH_ADVANCE - GLYPH_WIDTH)) / GLYPH_ADVANCE));
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= perLine) {
      line = candidate;
      continue;
    }
    if (line) {
      lines.push(line);
      if (lines.length === limit) return { lines: ellipsis(lines, perLine), truncated: true };
    }
    line = word;
    while (line.length >= perLine) {
      lines.push(line.slice(0, perLine));
      if (lines.length === limit) return { lines: ellipsis(lines, perLine), truncated: true };
      line = line.slice(perLine);
    }
  }
  if (line) lines.push(line);
  return { lines: lines.slice(0, limit), truncated: false };
}

/** The card as raw pixels, so tests and other renderers can use it without a PNG. */
export function ogImageRaster(options: OgImageOptions): Raster {
  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? DEFAULT_HEIGHT;
  const theme = options.theme ?? 'dark';
  const palette = PALETTE[theme];
  const accent = parseHex(options.accent ?? (theme === 'dark' ? '#4cc38a' : '#1f7a3d'));
  const ink = parseHex(palette.ink);
  const muted = parseHex(palette.muted);

  const raster: Raster = { width, height, data: new Uint8Array(width * height * 3) };
  fillGradient(raster, palette.from, palette.to);

  const padding = Math.round(width * 0.06);
  const maxWidth = width - padding * 2;
  const titleTop = padding + Math.round(height * 0.03);
  const footerSize = Math.round(height * 0.042);
  const footerTop = height - padding - footerSize;
  const descriptionSize = Math.round(height * 0.045);
  const descriptionLineHeight = descriptionSize * 1.45;

  // Shrink the headline until the whole title fits in three lines.
  let titleSize = Math.round(height * 0.13);
  let wrapped = wrap(options.title, titleSize, maxWidth, 3);
  while (wrapped.truncated && titleSize > Math.round(height * 0.075)) {
    titleSize -= 2;
    wrapped = wrap(options.title, titleSize, maxWidth, 3);
  }

  const titleWeight = Math.max(2, Math.round(titleSize * 0.075));
  const lineHeight = titleSize * 1.3;
  wrapped.lines.forEach((line, index) => {
    drawText(raster, line, padding, titleTop + index * lineHeight, titleSize, ink, titleWeight);
  });

  const ruleY = Math.round(titleTop + wrapped.lines.length * lineHeight + height * 0.025);
  drawRect(raster, padding, ruleY, Math.round(width * 0.12), Math.max(4, Math.round(height * 0.012)), accent);

  if (options.description) {
    const descriptionTop = ruleY + Math.round(height * 0.045);
    const room = Math.floor((footerTop - Math.round(height * 0.03) - descriptionTop) / descriptionLineHeight);
    const maxLines = Math.max(0, Math.min(2, room));
    if (maxLines > 0) {
      wrap(options.description, descriptionSize, maxWidth, maxLines).lines.forEach((line, index) => {
        drawText(raster, line, padding, descriptionTop + index * descriptionLineHeight, descriptionSize, muted, Math.max(1.5, descriptionSize * 0.07));
      });
    }
  }

  if (options.site) {
    drawText(raster, options.site, padding, footerTop, footerSize, ink, Math.max(1.5, footerSize * 0.07));
  }
  if (options.domain) {
    const domainWidth = textWidth(options.domain, footerSize);
    drawText(raster, options.domain, width - padding - domainWidth, footerTop, footerSize, muted, Math.max(1.5, footerSize * 0.07));
  }

  return raster;
}

/** The card as a PNG. Works in Node 18.17+, workers, Deno, Bun and browsers. */
export async function ogImagePng(options: OgImageOptions): Promise<Uint8Array> {
  const raster = ogImageRaster(options);
  return encodePng(raster.data, raster.width, raster.height);
}

/** The card as a `data:` URL, for an `<img>` in a preview or a test. */
export async function ogImageDataUrl(options: OgImageOptions): Promise<string> {
  const png = await ogImagePng(options);
  let binary = '';
  for (const byte of png) binary += String.fromCharCode(byte);
  return `data:image/png;base64,${btoa(binary)}`;
}

/**
 * The tags that point a page at its card, ready to spread into `page.images` or
 * to append to `head.tags`.
 */
export function ogImageTags(url: string, options: { width?: number; height?: number; alt?: string } = {}): MetaTag[] {
  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? DEFAULT_HEIGHT;
  const tags: MetaTag[] = [
    { tag: 'meta', property: 'og:image', content: url },
    { tag: 'meta', property: 'og:image:width', content: String(width) },
    { tag: 'meta', property: 'og:image:height', content: String(height) },
    { tag: 'meta', name: 'twitter:image', content: url },
  ];
  if (options.alt) {
    tags.push({ tag: 'meta', property: 'og:image:alt', content: options.alt });
    tags.push({ tag: 'meta', name: 'twitter:image:alt', content: options.alt });
  }
  return tags;
}
