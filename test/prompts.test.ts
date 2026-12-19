import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync('README.md', 'utf8');
const docs = readFileSync('docs/ai-prompts.md', 'utf8');

function block(source: string): string {
  const start = source.indexOf('<!-- ai-prompts:start -->');
  const end = source.indexOf('<!-- ai-prompts:end -->');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start + '<!-- ai-prompts:start -->'.length, end).trim();
}

const prompts = [...block(docs).matchAll(/### (.+)\n\n```text\n([\s\S]*?)```/g)].map((match) => ({
  name: match[1]!.trim(),
  text: match[2]!.trim(),
}));

describe('the setup prompts', () => {
  it('are word for word the same in the README and in the docs', () => {
    expect(block(readme)).toBe(block(docs));
  });

  it('cover one prompt per tool', () => {
    expect(prompts.map((prompt) => prompt.name)).toEqual(['Codex', 'Claude', 'Gemini and Antigravity', 'opencode', 'Any other AI tool']);
  });

  it('ask for the same five steps in every prompt', () => {
    for (const prompt of prompts) {
      expect({ name: prompt.name, install: prompt.text.includes('npm install seoforge') }).toEqual({ name: prompt.name, install: true });
      expect({ name: prompt.name, init: prompt.text.includes('seoforge init --url') }).toEqual({ name: prompt.name, init: true });
      expect({ name: prompt.name, audit: prompt.text.includes('seoforge audit') }).toEqual({ name: prompt.name, audit: true });
      expect({ name: prompt.name, canonical: prompt.text.includes('canonical') }).toEqual({ name: prompt.name, canonical: true });
      expect({ name: prompt.name, llms: prompt.text.includes('llms.txt') }).toEqual({ name: prompt.name, llms: true });
      expect({ name: prompt.name, readme: prompt.text.includes('README') }).toEqual({ name: prompt.name, readme: true });
      expect({ name: prompt.name, diff: prompt.text.includes('diff') }).toEqual({ name: prompt.name, diff: true });
      expect({ name: prompt.name, score: prompt.text.includes('score') }).toEqual({ name: prompt.name, score: true });
    }
  });

  it('tell the tool not to invent an API', () => {
    for (const prompt of prompts) {
      expect({ name: prompt.name, guarded: /invent|do not write|not document/i.test(prompt.text) }).toEqual({ name: prompt.name, guarded: true });
    }
  });

  it('name every adapter a project could need', () => {
    for (const prompt of prompts) {
      for (const adapter of ['seoforge/next', 'seoforge/vite', 'seoforge/astro', 'seoforge/nuxt', 'seoforge/node']) {
        expect({ name: prompt.name, adapter, found: prompt.text.includes(adapter) }).toEqual({ name: prompt.name, adapter, found: true });
      }
    }
  });

  it('are short enough to paste in one go', () => {
    for (const prompt of prompts) {
      const words = prompt.text.split(/\s+/).filter(Boolean).length;
      expect({ name: prompt.name, fits: words < 320 }).toEqual({ name: prompt.name, fits: true });
    }
  });

  it('are different from each other where the tools differ', () => {
    const openings = new Set(prompts.map((prompt) => prompt.text.split('\n')[0]));
    expect(openings.size).toBe(prompts.length);
    expect(prompts.find((prompt) => prompt.name === 'Claude')?.text).toContain('Explore first');
    expect(prompts.find((prompt) => prompt.name === 'Codex')?.text).toContain('Work in the repo');
    expect(prompts.find((prompt) => prompt.name === 'Gemini and Antigravity')?.text).toContain('browser');
  });
});
