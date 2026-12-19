import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import type { BuildSeoOptions, Issue, SeoArtifacts } from './types.js';
import { buildSeo } from './build.js';
import { checkPage, formatReport, type CheckOptions, type PageCheck } from './check.js';

const USAGE = `seoforge <command> [options]

Commands:
  build [--config <file>] [--out <dir>] [--json] [--quiet] [--force]
      Read a config file, build every artifact and write them to a directory.
      Nothing is written when the checks find an error, unless you pass --force.

  check <url> [--json] [--no-site-files] [--timeout <ms>]
      Fetch a live page and report canonical, hreflang, JSON-LD, robots and llms.txt problems.

  help
      Show this message.

Examples:
  npx seoforge build --config seo.config.ts --out public
  npx seoforge check https://example.com/pricing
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
