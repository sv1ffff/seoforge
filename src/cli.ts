import { access, readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import type { BuildSeoOptions, Issue, SeoArtifacts } from './types.js';
import { buildSeo } from './build.js';
import { checkPage, fetchPage, formatReport, type CheckOptions, type PageCheck } from './check.js';
import { auditSite } from './audit/index.js';
import { auditToHtml, auditToMarkdown, formatAudit } from './audit/report.js';
import { compareAudits, formatComparison } from './audit/compare.js';
import { scoreBadge } from './badge.js';
import { indexNowKeyFile, isValidIndexNowKey, submitIndexNow } from './indexnow.js';
import { explainRule, explainType, formatRule, formatType, listRules, listTypes } from './catalog.js';
import { migrateConfig, migrationNotes, renderMigratedConfig } from './migrate.js';
import {
  SearchConsoleError,
  createSearchConsoleClient,
  findOpportunities,
  summarizePerformance,
  type SearchAnalyticsRow,
} from './search-console.js';
import type { AuditOptions, AuditReport } from './audit/types.js';

const USAGE = `seoforge <command> [options]

Commands:
  build [--config <file>] [--out <dir>] [--json] [--quiet] [--force]
      Read a config file, build every artifact and write them to a directory.
      Nothing is written when the checks find an error, unless you pass --force.

  check <url> [--json] [--no-site-files] [--timeout <ms>]
      Fetch a live page and report canonical, hreflang, JSON-LD, robots and llms.txt problems.

  audit <url> [--max-pages <n>] [--concurrency <n>] [--min-score <n>] [--fail-on-errors] [--json] [--markdown <file>]
        [--html <file>] [--badge <file>] [--baseline <file>] [--save-baseline <file>] [--fail-on-regression]
      Crawl a site, score six areas out of 100, and list every problem with a fix.
      --baseline compares against an earlier report; --fail-on-regression exits 1 when it got worse.

  init [--url <url>] [--out <file>] [--force]
      Write a starter seo.config.mjs, filled in from a live page when you give a URL.

  migrate [file] [--out <file>] [--print] [--force]
      Read a next-sitemap or next-seo config and write a seoforge config,
      reporting what carried over and what needs a decision.

  explain <rule> [--list] [--json]
      Explain what a rule means, why it matters and how to fix it.
      With --list, print every rule code the package knows.

  gsc --property <url> [--days <n>] [--limit <n>] [--endpoint <url>] [--json]
      Read your own Search Console data: clicks, impressions, the queries closest
      to page one and the pages Google is not indexing. Needs three env vars from
      an OAuth client in your own Google Cloud project:
      GSC_CLIENT_ID, GSC_CLIENT_SECRET, GSC_REFRESH_TOKEN.

  indexnow <url...> --key <key> [--key-location <url>] [--host <host>] [--endpoint <url>] [--dry-run]
      Tell IndexNow about pages that changed, so Bing and the rest fetch them now.
      Host the key file first: the command prints the path and the contents.

  help
      Show this message.

Examples:
  npx seoforge init --url https://example.com
  npx seoforge build --config seo.config.mjs --out public
  npx seoforge audit https://example.com --min-score 80
  npx seoforge check https://example.com/pricing
  npx seoforge gsc --property https://example.com/
  npx seoforge indexnow https://example.com/new-page --key a1b2c3d4e5f60718
  npx seoforge explain CANONICAL_MISSING
`;

export interface CliIo {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

export interface CliOptions {
  cwd?: string;
  fetch?: typeof fetch;
}

interface LoadedConfig {
  options: BuildSeoOptions;
  outDir?: string;
}

function isBuildOptions(value: unknown): value is BuildSeoOptions {
  return Boolean(value) && typeof value === 'object' && 'site' in (value as Record<string, unknown>);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Turns a config import failure into something a person can act on. The `.ts`
 * case is the one people hit: type stripping only exists on newer Node.
 */
export function configLoadHint(path: string, error: unknown): string {
  const message = errorMessage(error);
  if (/Unknown file extension|Cannot find module/.test(message) && path.endsWith('.ts')) {
    return (
      `Could not load ${path}. TypeScript configs need Node 22.18 or newer, which strips types on import. ` +
      `On an older Node, point --config at a .mjs or .js file instead.`
    );
  }
  return message;
}

/**
 * Loads a config file. Accepted shapes, in order: a BuildSeoOptions object,
 * `{ seo: BuildSeoOptions, outDir? }`, or a function returning either.
 */
export async function loadConfigFile(path: string): Promise<LoadedConfig> {
  const file = pathToFileURL(resolve(path)).href;
  let module: Record<string, unknown>;
  try {
    module = (await import(file)) as Record<string, unknown>;
  } catch (error) {
    throw new Error(configLoadHint(path, error));
  }

  let candidate = module.default ?? module.seoConfig ?? module.config ?? module.seo;
  if (typeof candidate === 'function') {
    candidate = await (candidate as () => unknown | Promise<unknown>)();
  }
  if (!candidate || typeof candidate !== 'object') {
    throw new Error(`${path} does not export a config. Export a default object with a "site" field.`);
  }

  const record = candidate as Record<string, unknown>;
  if (isBuildOptions(record)) {
    const outDir = typeof record.outDir === 'string' ? record.outDir : undefined;
    return { options: record, ...(outDir ? { outDir } : {}) };
  }
  const nested = record.seo;
  if (isBuildOptions(nested)) {
    const outDir = typeof record.outDir === 'string' ? record.outDir : undefined;
    return { options: nested, ...(outDir ? { outDir } : {}) };
  }

  throw new Error(`${path} exports an object without a "site" field, so there is nothing to build.`);
}

async function runAudit(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: {
      json: { type: 'boolean', default: false },
      'max-pages': { type: 'string' },
      concurrency: { type: 'string' },
      'min-score': { type: 'string' },
      'fail-on-errors': { type: 'boolean', default: false },
      markdown: { type: 'string' },
      html: { type: 'string' },
      badge: { type: 'string' },
      baseline: { type: 'string' },
      'save-baseline': { type: 'string' },
      'fail-on-regression': { type: 'boolean', default: false },
      'no-site-files': { type: 'boolean', default: false },
      quiet: { type: 'boolean', short: 'q', default: false },
    },
  });

  const target = parsed.positionals[0];
  if (!target) {
    io.stderr('seoforge: audit needs a URL, for example: seoforge audit https://example.com');
    return 2;
  }

  const auditOptions: AuditOptions = { siteFiles: !parsed.values['no-site-files'] };
  if (options.fetch) auditOptions.fetch = options.fetch;
  const maxPages = Number(parsed.values['max-pages']);
  if (Number.isFinite(maxPages) && maxPages > 0) auditOptions.maxPages = maxPages;
  const concurrency = Number(parsed.values.concurrency);
  if (Number.isFinite(concurrency) && concurrency > 0) auditOptions.concurrency = concurrency;

  let report;
  try {
    report = await auditSite(target, auditOptions);
  } catch (error) {
    io.stderr(`seoforge: could not audit ${target}: ${errorMessage(error)}`);
    return 2;
  }

  if (parsed.values.json) {
    io.stdout(JSON.stringify(report, null, 2));
  } else if (!parsed.values.quiet) {
    io.stdout(formatAudit(report));
  }

  const reports: Array<[string | undefined, string]> = [
    [parsed.values.markdown, auditToMarkdown(report)],
    [parsed.values.html, auditToHtml(report)],
    [parsed.values.badge, scoreBadge(report)],
  ];
  for (const [name, body] of reports) {
    if (!name) continue;
    const file = resolve(options.cwd ?? process.cwd(), name);
    await writeFile(file, body, 'utf8');
    if (!parsed.values.quiet && !parsed.values.json) io.stdout(`\nwrote ${file}`);
  }

  if (parsed.values['save-baseline']) {
    const file = resolve(options.cwd ?? process.cwd(), parsed.values['save-baseline']);
    await writeFile(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    if (!parsed.values.quiet && !parsed.values.json) io.stdout(`\nwrote ${file}`);
  }

  if (parsed.values.baseline) {
    const file = resolve(options.cwd ?? process.cwd(), parsed.values.baseline);
    let previous: AuditReport;
    try {
      previous = JSON.parse(await readFile(file, 'utf8')) as AuditReport;
    } catch (error) {
      io.stderr(`seoforge: could not read the baseline at ${file} (${errorMessage(error)}).`);
      return 2;
    }

    const comparison = compareAudits(previous, report);
    if (!parsed.values.quiet) io.stdout(`\n${formatComparison(comparison)}`);
    if (parsed.values['fail-on-regression'] && comparison.regressed) {
      io.stderr(`seoforge: the score regressed from ${comparison.score.before} to ${comparison.score.after}.`);
      return 1;
    }
  }

  const minScore = Number(parsed.values['min-score']);
  if (Number.isFinite(minScore) && report.score.total < minScore) {
    io.stderr(`seoforge: score ${report.score.total} is below the minimum of ${minScore}.`);
    return 1;
  }

  if (parsed.values['fail-on-errors']) {
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    if (errors.length > 0) {
      io.stderr(`seoforge: ${errors.length} error(s) found: ${errors.map((issue) => issue.code).join(', ')}.`);
      return 1;
    }
  }
  return 0;
}

const MIGRATION_FILES = [
  'next-sitemap.config.js',
  'next-sitemap.config.cjs',
  'next-sitemap.config.mjs',
  'next-seo.config.js',
  'next-seo.config.ts',
  'next-seo.config.mjs',
];

async function runMigrate(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      print: { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
    },
  });

  const cwd = options.cwd ?? process.cwd();
  const given = parsed.positionals[0];
  let file = given ? resolve(cwd, given) : '';

  if (!file) {
    for (const candidate of MIGRATION_FILES) {
      const path = resolve(cwd, candidate);
      try {
        await access(path);
        file = path;
        break;
      } catch {
        // Try the next one.
      }
    }
  }

  if (!file) {
    io.stderr(`seoforge: no config to migrate. Pass a file, or keep one of: ${MIGRATION_FILES.join(', ')}.`);
    return 2;
  }

  let source: string;
  try {
    source = await readFile(file, 'utf8');
  } catch (error) {
    io.stderr(`seoforge: could not read ${file} (${errorMessage(error)}).`);
    return 2;
  }

  const result = migrateConfig(basename(file), source);
  if (result.source === 'unknown') {
    io.stderr(`seoforge: ${file} does not look like a next-sitemap or next-seo config.`);
    return 2;
  }

  const rendered = renderMigratedConfig(result);
  if (parsed.values.print) {
    io.stdout(rendered);
  }

  for (const note of migrationNotes(result)) io.stdout(note);

  if (!parsed.values.print) {
    const target = resolve(cwd, parsed.values.out ?? 'seo.config.mjs');
    if (!parsed.values.force) {
      try {
        await access(target);
        io.stderr(`seoforge: ${target} already exists. Pass --force to overwrite it.`);
        return 2;
      } catch {
        // Missing file is what we want.
      }
    }
    await writeFile(target, rendered, 'utf8');
    io.stdout(`wrote ${target}`);
  }

  return 0;
}

async function runExplain(args: string[], io: CliIo): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: { list: { type: 'boolean', default: false }, json: { type: 'boolean', default: false } },
  });

  if (parsed.values.list || parsed.positionals.length === 0) {
    const rules = listRules();
    if (parsed.values.json) {
      io.stdout(JSON.stringify(rules, null, 2));
      return 0;
    }
    for (const rule of rules) io.stdout(`${rule.code.padEnd(30)} ${rule.what}`);
    io.stdout('');
    io.stdout(`Config types: ${listTypes().map((type) => type.name).join(', ')}. "seoforge explain SiteInfo" prints the fields.`);
    return 0;
  }

  const code = parsed.positionals[0]!;
  const doc = explainRule(code);
  if (doc) {
    io.stdout(parsed.values.json ? JSON.stringify(doc, null, 2) : formatRule(doc));
    return 0;
  }

  const type = explainType(code);
  if (type) {
    io.stdout(parsed.values.json ? JSON.stringify(type, null, 2) : formatType(type));
    return 0;
  }

  io.stderr(
    `seoforge: no rule called "${code}". Run "seoforge explain --list" to see every code, or "seoforge explain SiteInfo" for a config type.`,
  );
  return 2;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function runSearchConsole(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: {
      property: { type: 'string', short: 'p' },
      days: { type: 'string', default: '28' },
      limit: { type: 'string', default: '10' },
      endpoint: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  });

  const property = parsed.values.property?.trim();
  if (!property) {
    io.stderr('seoforge: gsc needs --property, the site exactly as Search Console lists it, such as https://example.com/.');
    return 2;
  }

  const days = Number(parsed.values.days);
  if (!Number.isFinite(days) || days < 1 || days > 480) {
    io.stderr('seoforge: --days must be between 1 and 480.');
    return 2;
  }

  const clientId = process.env.GSC_CLIENT_ID;
  const clientSecret = process.env.GSC_CLIENT_SECRET;
  const refreshToken = process.env.GSC_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    io.stderr('seoforge: gsc needs GSC_CLIENT_ID, GSC_CLIENT_SECRET and GSC_REFRESH_TOKEN in the environment. See the Search Console section of the README for the one-time OAuth setup.');
    return 2;
  }

  const client = createSearchConsoleClient({
    clientId,
    clientSecret,
    refreshToken,
    fetch: options.fetch,
    endpoint: parsed.values.endpoint,
  });

  const endDate = new Date();
  endDate.setUTCDate(endDate.getUTCDate() - 2);
  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - (days - 1));

  const limit = Math.max(1, Number(parsed.values.limit) || 10);

  try {
    const queries = await client.query(property, {
      startDate: isoDate(startDate),
      endDate: isoDate(endDate),
      dimensions: ['query'],
      rowLimit: 500,
    });
    const pages = await client.query(property, {
      startDate: isoDate(startDate),
      endDate: isoDate(endDate),
      dimensions: ['page'],
      rowLimit: 500,
    });

    const summary = summarizePerformance(queries.rows);
    const opportunities = findOpportunities(queries.rows, { limit });
    const topPages = [...pages.rows].sort((a, b) => b.clicks - a.clicks).slice(0, limit);

    if (parsed.values.json) {
      io.stdout(
        JSON.stringify(
          {
            property,
            startDate: isoDate(startDate),
            endDate: isoDate(endDate),
            summary,
            opportunities,
            topPages,
          },
          null,
          2,
        ),
      );
      return 0;
    }

    io.stdout(`${property}  ${isoDate(startDate)} to ${isoDate(endDate)}`);
    io.stdout(
      `${summary.clicks} clicks from ${summary.impressions} impressions, ${(summary.ctr * 100).toFixed(2)}% CTR, average position ${summary.position.toFixed(1)} across ${summary.rows} queries`,
    );

    if (opportunities.length > 0) {
      io.stdout('');
      io.stdout('Worth doing next:');
      for (const opportunity of opportunities) {
        io.stdout(`  [${opportunity.kind}] ${opportunity.advice}`);
      }
    } else {
      io.stdout('');
      io.stdout('Nothing in striking distance with enough impressions to act on yet.');
    }

    if (topPages.length > 0) {
      io.stdout('');
      io.stdout('Top pages:');
      for (const page of topPages) io.stdout(`  ${page.clicks} clicks  ${page.impressions} impressions  ${page.keys[0] ?? ''}`);
    }

    return 0;
  } catch (error) {
    if (error instanceof SearchConsoleError) {
      io.stderr(error.message);
      return 1;
    }
    io.stderr(`seoforge: ${errorMessage(error)}`);
    return 1;
  }
}

async function runIndexNow(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: {
      key: { type: 'string', short: 'k' },
      'key-location': { type: 'string' },
      host: { type: 'string' },
      endpoint: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
  });

  const key = parsed.values.key?.trim();
  if (!key || !isValidIndexNowKey(key)) {
    io.stderr('seoforge: indexnow needs --key with 8 to 128 characters: letters, digits or dashes.');
    return 2;
  }
  if (parsed.positionals.length === 0) {
    io.stderr('seoforge: indexnow needs at least one URL.');
    return 2;
  }

  const keyFile = indexNowKeyFile(key);
  io.stdout(`key file: ${keyFile.path} containing "${keyFile.body}"`);

  if (parsed.values['dry-run']) {
    io.stdout(`would submit ${parsed.positionals.length} URL(s) to ${parsed.values.endpoint ?? 'IndexNow'}`);
    return 0;
  }

  const result = await submitIndexNow({
    key,
    urls: parsed.positionals,
    ...(parsed.values['key-location'] ? { keyLocation: parsed.values['key-location'] } : {}),
    ...(parsed.values.host ? { host: parsed.values.host } : {}),
    ...(parsed.values.endpoint ? { endpoint: parsed.values.endpoint } : {}),
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  if (!result.ok) {
    io.stderr(`seoforge: IndexNow refused the submission (${result.status}): ${result.error}`);
    return 1;
  }

  io.stdout(`submitted ${result.submitted} URL(s) to ${result.endpoint} for ${result.host}`);
  return 0;
}

function starterConfig(site: { name: string; url: string; description?: string; locale: string }): string {
  const today = new Date().toISOString().slice(0, 10);
  const description = site.description?.trim();
  const descriptionLine = description
    ? `    description: ${JSON.stringify(description)},\n`
    : '    // Add one sentence about the site. It becomes the meta description and the llms.txt summary.\n';
  const route: Record<string, string> = { url: '/', title: site.name, lastmod: today };
  if (description) route.description = description;
  return `// seoforge config. Change the site details, add your routes, then run:
//   npx seoforge build
export default {
  site: {
    name: ${JSON.stringify(site.name)},
    url: ${JSON.stringify(site.url)},
${descriptionLine}    locale: ${JSON.stringify(site.locale)},
  },
  routes: [${JSON.stringify(route, null, 2).replace(/\n/g, '\n  ')}],
  robots: { ai: 'deny-training' },
};
`;
}

async function runInit(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: false,
    options: {
      url: { type: 'string', short: 'u' },
      out: { type: 'string', short: 'o' },
      force: { type: 'boolean', default: false },
    },
  });

  const cwd = options.cwd ?? process.cwd();
  const target = resolve(cwd, parsed.values.out ?? 'seo.config.mjs');

  if (!parsed.values.force) {
    try {
      await access(target);
      io.stderr(`seoforge: ${target} already exists. Pass --force to overwrite it.`);
      return 2;
    } catch {
      // Missing file is what we want.
    }
  }

  const site: { name: string; url: string; description?: string; locale: string } = {
    name: 'My site',
    url: 'https://example.com',
    locale: 'en',
  };

  if (parsed.values.url) {
    try {
      const snapshot = await fetchPage(parsed.values.url, { fetch: options.fetch });
      const parsedUrl = new URL(parsed.values.url.startsWith('http') ? parsed.values.url : `https://${parsed.values.url}`);
      site.url = parsedUrl.origin;
      if (snapshot.title) site.name = snapshot.title;
      if (snapshot.description) site.description = snapshot.description;
    } catch (error) {
      io.stderr(`seoforge: could not read ${parsed.values.url} (${errorMessage(error)}). Writing a blank config instead.`);
    }
  }

  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, starterConfig(site), 'utf8');
  io.stdout(`wrote ${target}`);
  io.stdout('next: add your routes to the config, then run: npx seoforge build');
  return 0;
}

function printIssues(issues: Issue[], io: CliIo): number {
  let errors = 0;
  for (const issue of issues) {
    const line = `${issue.severity.toUpperCase()} ${issue.code}${issue.path ? ` (${issue.path})` : ''}: ${issue.message}`;
    if (issue.severity === 'error') {
      errors += 1;
      io.stderr(line);
    } else {
      io.stdout(line);
    }
  }
  return errors;
}

/** Writes the artifact files. Paths are relative to `outDir`. */
export async function writeArtifacts(artifacts: SeoArtifacts, outDir: string): Promise<string[]> {
  const root = resolve(outDir);
  const written: string[] = [];
  for (const [name, contents] of Object.entries(artifacts.files)) {
    const target = join(root, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents, 'utf8');
    written.push(target);
  }
  return written;
}

async function runBuild(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: false,
    options: {
      config: { type: 'string', short: 'c' },
      out: { type: 'string', short: 'o' },
      json: { type: 'boolean', default: false },
      quiet: { type: 'boolean', short: 'q', default: false },
      force: { type: 'boolean', default: false },
    },
  });

  const cwd = options.cwd ?? process.cwd();
  const configPath = resolve(cwd, parsed.values.config ?? 'seo.config.ts');
  let loaded: LoadedConfig;
  try {
    loaded = await loadConfigFile(configPath);
  } catch (error) {
    io.stderr(`seoforge: ${errorMessage(error)}`);
    return 2;
  }

  const artifacts = buildSeo(loaded.options);
  const outDir = resolve(cwd, parsed.values.out ?? loaded.outDir ?? 'public');
  const errors = artifacts.issues.filter((issue) => issue.severity === 'error').length;

  // A broken canonical or an absolute-URL mistake should not reach the output
  // directory, because the next deploy would ship it.
  if (errors > 0 && !parsed.values.force) {
    if (parsed.values.json) {
      io.stdout(JSON.stringify({ written: [], issues: artifacts.issues, errorCount: errors }, null, 2));
    } else {
      printIssues(artifacts.issues, io);
    }
    io.stderr('seoforge: nothing written because the checks found errors. Fix them, or pass --force to write anyway.');
    return 1;
  }

  const written = await writeArtifacts(artifacts, outDir);

  if (parsed.values.json) {
    // Machine-readable output: nothing else goes to stdout.
    io.stdout(JSON.stringify({ written, issues: artifacts.issues, errorCount: errors }, null, 2));
    return errors > 0 ? 1 : 0;
  }

  if (!parsed.values.quiet) {
    for (const file of written) io.stdout(`wrote ${file}`);
  }
  printIssues(artifacts.issues, io);
  return errors > 0 ? 1 : 0;
}

async function runCheck(args: string[], io: CliIo, options: CliOptions): Promise<number> {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: {
      json: { type: 'boolean', default: false },
      'site-files': { type: 'boolean', default: true },
      'no-site-files': { type: 'boolean', default: false },
      timeout: { type: 'string' },
    },
  });

  const url = parsed.positionals[0];
  if (!url) {
    io.stderr('seoforge: check needs a URL, for example: seoforge check https://example.com');
    return 2;
  }

  let normalized = url;
  if (!/^https?:\/\//i.test(url)) normalized = `https://${url}`;

  const checkOptions: CheckOptions = {
    siteFiles: parsed.values['no-site-files'] ? false : parsed.values['site-files'] !== false,
  };
  if (options.fetch) checkOptions.fetch = options.fetch;
  const timeout = parsed.values.timeout ? Number(parsed.values.timeout) : undefined;
  if (timeout !== undefined && Number.isFinite(timeout)) checkOptions.timeoutMs = timeout;

  let report: PageCheck;
  try {
    report = await checkPage(normalized, checkOptions);
  } catch (error) {
    io.stderr(`seoforge: could not fetch ${normalized}: ${errorMessage(error)}`);
    return 2;
  }

  if (parsed.values.json) {
    io.stdout(JSON.stringify(report, null, 2));
  } else {
    io.stdout(formatReport(report));
  }

  const errors = report.issues.filter((issue) => issue.severity === 'error').length;
  return errors > 0 ? 1 : 0;
}

/** Runs the CLI and returns the exit code. */
export async function runCli(argv: string[], io: CliIo, options: CliOptions = {}): Promise<number> {
  const [command, ...rest] = argv;

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    io.stdout(USAGE);
    return command ? 0 : 2;
  }

  if (command === '--version' || command === '-v') {
    io.stdout(version());
    return 0;
  }

  try {
    if (command === 'build') return await runBuild(rest, io, options);
    if (command === 'check') return await runCheck(rest, io, options);
    if (command === 'audit') return await runAudit(rest, io, options);
    if (command === 'init') return await runInit(rest, io, options);
    if (command === 'indexnow') return await runIndexNow(rest, io, options);
    if (command === 'gsc' || command === 'search-console') return await runSearchConsole(rest, io, options);
    if (command === 'explain') return await runExplain(rest, io);
    if (command === 'migrate') return await runMigrate(rest, io, options);
  } catch (error) {
    io.stderr(`seoforge: ${errorMessage(error)}`);
    return 2;
  }

  io.stderr(`seoforge: unknown command "${command}". Run "seoforge help".`);
  return 2;
}

function version(): string {
  const require = createRequire(import.meta.url);
  return (require('../package.json') as { version: string }).version;
}

/** Entry point used by the `seoforge` bin. */
export async function main(): Promise<void> {
  const code = await runCli(process.argv.slice(2), {
    stdout: (line) => process.stdout.write(`${line}\n`),
    stderr: (line) => process.stderr.write(`${line}\n`),
  });
  process.exitCode = code;
}
