import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { explainRule, explainType, formatRule, formatType, listRules, listTypes } from '../src/index.js';
import { runCli, type CliIo } from '../src/cli.js';

function collector(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
}

const source = (path: string) => readFileSync(join(process.cwd(), 'src', path), 'utf8');

describe('the rule catalogue', () => {
  it('explains a rule in plain words', () => {
    const doc = explainRule('canonical_missing');
    expect(doc?.code).toBe('CANONICAL_MISSING');
    expect(doc?.why.length).toBeGreaterThan(20);
    expect(doc?.fix.length).toBeGreaterThan(20);
  });

  it('returns nothing for a rule it does not know', () => {
    expect(explainRule('NOT_A_RULE')).toBeUndefined();
  });

  it('has an entry for every rule the package can report', () => {
    const codes = new Set<string>();
    for (const file of ['audit/rules.ts', 'validate.ts', 'jsonld/validate.ts', 'audit/index.ts']) {
      for (const match of source(file).matchAll(/['"]([A-Z][A-Z0-9_]{4,})['"]/g)) codes.add(match[1]!);
    }
    const known = new Set(listRules().map((rule) => rule.code));
    const missing = [...codes].filter((code) => !known.has(code) && /^[A-Z_]+$/.test(code));
    expect(missing).toEqual([]);
  });

  it('formats a rule for a terminal', () => {
    const text = formatRule(explainRule('THIN_CONTENT')!);
    expect(text).toContain('THIN_CONTENT (audit)');
    expect(text).toContain('How to fix it:');
  });

  it('lists the rules in order', () => {
    const codes = listRules().map((rule) => rule.code);
    expect(codes.length).toBeGreaterThan(60);
    expect([...codes].sort((a, b) => a.localeCompare(b))).toEqual(codes);
  });
});

describe('the config type catalogue', () => {
  it('documents SiteInfo field by field', () => {
    const doc = explainType('siteinfo');
    expect(doc?.name).toBe('SiteInfo');
    expect(doc?.fields.map((field) => field.name)).toContain('url');
    expect(doc?.what.length).toBeGreaterThan(40);
  });

  it('formats a type for a terminal', () => {
    const text = formatType(explainType('SiteInfo')!);
    expect(text).toContain('SiteInfo (type)');
    expect(text).toContain('Fields:');
    expect(text).toContain('The absolute https origin');
  });

  it('lists the types and knows nothing about the rest', () => {
    expect(listTypes().map((type) => type.name)).toEqual(['SiteInfo']);
    expect(explainType('NOPE')).toBeUndefined();
  });

  it('explains a type from the command line', async () => {
    const io = collector();
    expect(await runCli(['explain', 'SiteInfo'], io)).toBe(0);
    expect(io.out.join('\n')).toContain('What it is:');

    const json = collector();
    await runCli(['explain', 'siteinfo', '--json'], json);
    expect(JSON.parse(json.out.join('\n')).name).toBe('SiteInfo');
  });

  it('points at the types when it lists the rules', async () => {
    const io = collector();
    await runCli(['explain', '--list'], io);
    expect(io.out.join('\n')).toContain('Config types: SiteInfo');
  });
});

describe('the explain command', () => {
  it('explains one rule', async () => {
    const io = collector();
    expect(await runCli(['explain', 'JSONLD_MISSING'], io)).toBe(0);
    expect(io.out.join('\n')).toContain('JSONLD_MISSING');
    expect(io.out.join('\n')).toContain('What it saw:');
  });

  it('prints json when asked', async () => {
    const io = collector();
    await runCli(['explain', 'NOINDEX', '--json'], io);
    expect(JSON.parse(io.out.join('\n')).code).toBe('NOINDEX');
  });

  it('lists every rule', async () => {
    const io = collector();
    expect(await runCli(['explain', '--list'], io)).toBe(0);
    expect(io.out.length).toBeGreaterThan(60);
    expect(io.out.join('\n')).toContain('CANONICAL_MISSING');

    const json = collector();
    await runCli(['explain', '--list', '--json'], json);
    expect(JSON.parse(json.out.join('\n')).length).toBeGreaterThan(60);
  });

  it('lists the rules when given no code', async () => {
    const io = collector();
    expect(await runCli(['explain'], io)).toBe(0);
    expect(io.out.length).toBeGreaterThan(60);
  });

  it('refuses a code it does not know', async () => {
    const io = collector();
    expect(await runCli(['explain', 'NOPE'], io)).toBe(2);
    expect(io.err.join('\n')).toContain('no rule called');
  });
});
