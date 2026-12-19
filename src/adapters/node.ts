import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { BuildSeoOptions, SeoArtifacts } from '../types.js';
import { buildSeo } from '../build.js';

export interface WriteSeoOptions {
  /** Write only these keys of `artifacts.files`. Default: all of them. */
  files?: string[];
  /** Print each written path. Default false. */
  log?: boolean;
  /** Text appended after each file name in the log line. */
  label?: string;
}

/**
 * Writes the generated files into `outDir`. File names are relative paths, so
 * `sitemap-1.xml` lands at the root of `outDir`.
 */
export async function writeSeoFiles(
  artifacts: SeoArtifacts,
  outDir: string,
  options: WriteSeoOptions = {},
): Promise<string[]> {
  const root = resolve(outDir);
  const entries = Object.entries(artifacts.files).filter(
    ([name]) => !options.files || options.files.includes(name),
  );

  const written: string[] = [];
  for (const [name, contents] of entries) {
    const target = join(root, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents, 'utf8');
    written.push(target);
    if (options.log) console.log(`seoforge: wrote ${target}`);
  }

  return written;
}

export interface GenerateSeoOptions extends BuildSeoOptions {
  /** Directory to write the files into. */
  outDir: string;
  /** Write only these files. Default: all of them. */
  files?: string[];
  log?: boolean;
}

/** `buildSeo` plus a write to disk. Handy in a postbuild script. */
export async function generateSeo(options: GenerateSeoOptions): Promise<{ artifacts: SeoArtifacts; written: string[] }> {
  const { outDir, files, log, ...buildOptions } = options;
  const artifacts = buildSeo(buildOptions);
  const written = await writeSeoFiles(artifacts, outDir, { ...(files ? { files } : {}), ...(log ? { log } : {}) });
  return { artifacts, written };
}
