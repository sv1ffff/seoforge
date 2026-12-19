import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { notesFor, releaseNotes } from '../scripts/release-notes.mjs';

const changelog = readFileSync('CHANGELOG.md', 'utf8');
const version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
const sample = ['# Package', '', '## 1.1.0', '', '- New thing.', '', '## 1.0.0', '', '- First thing.', ''].join('\n');

describe('the changelog', () => {
  it('has an entry for the version in package.json', () => {
    expect(notesFor(version, changelog).length).toBeGreaterThan(0);
  });

  it('lists the newest version first', () => {
    const headings = [...changelog.matchAll(/^## (\d+\.\d+\.\d+)$/gm)].map((match) => match[1]!);
    expect(headings[0]).toBe(version);
    const sorted = [...headings].sort((a, b) => {
      const [a1, a2, a3] = a.split('.').map(Number);
      const [b1, b2, b3] = b.split('.').map(Number);
      return b1! - a1! || b2! - a2! || b3! - a3!;
    });
    expect(headings).toEqual(sorted);
  });

  it('has a body under every version heading', () => {
    for (const match of changelog.matchAll(/^## (\d+\.\d+\.\d+)$/gm)) {
      expect({ version: match[1], body: notesFor(match[1]!, changelog).length > 0 }).toEqual({ version: match[1], body: true });
    }
  });
});

describe('notesFor', () => {

  it('returns the section for one version, without the heading', () => {
    expect(notesFor('1.1.0', sample)).toBe('- New thing.');
    expect(notesFor('1.0.0', sample)).toBe('- First thing.');
  });

  it('returns nothing for a version that is not there', () => {
    expect(notesFor('0.9.0', sample)).toBe('');
  });

  it('stops at the next version heading', () => {
    expect(notesFor('1.1.0', sample)).not.toContain('First thing');
  });
});

describe('releaseNotes', () => {
  it('falls back to a line that points at the changelog', () => {
    expect(releaseNotes('9.9.9', '- nothing')).toBe('seoforge 9.9.9. See CHANGELOG.md for the details.');
  });

  it('uses the changelog section when there is one', () => {
    expect(releaseNotes('1.0.0', sample)).toBe('- First thing.');
  });
});

describe('the script as a command', () => {
  it('prints the notes for the version in package.json by default', () => {
    const output = execFileSync('node', ['scripts/release-notes.mjs'], { encoding: 'utf8' });
    expect(output.trim()).toBe(notesFor(version, changelog));
  });

  it('takes a version as its argument', () => {
    const output = execFileSync('node', ['scripts/release-notes.mjs', '0.4.0'], { encoding: 'utf8' });
    expect(output).toContain('IndexNow');
    expect(output).not.toContain('Setup prompts');
  });
});
