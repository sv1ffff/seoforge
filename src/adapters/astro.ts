import { fileURLToPath } from 'node:url';
import { writeSeoFiles } from './node.js';
import { buildSeo } from '../build.js';
import type { BuildSeoOptions } from '../types.js';

export interface AstroBuildDoneOptions {
  /** Astro hands you a URL for the output directory. */
  dir: URL;
}

export interface AstroIntegration {
  name: string;
  hooks: {
    'astro:build:done': (options: AstroBuildDoneOptions) => Promise<void>;
  };
}

/**
 * Astro integration: writes sitemap.xml, robots.txt, llms.txt and
 * llms-full.txt into the build output after Astro finishes.
 *
 * ```js
 * // astro.config.mjs
 * import { seoIntegration } from 'seoforge/astro';
 * export default defineConfig({ integrations: [seoIntegration(seoConfig)] });
 * ```
 *
 * For SSR output, use the handlers from `seoforge/http` in endpoint files
 * instead; this hook only runs on a static build.
 */
export function seoIntegration(options: BuildSeoOptions & { files?: string[] }): AstroIntegration {
  return {
    name: 'seoforge',
    hooks: {
      async 'astro:build:done'({ dir }) {
        const artifacts = buildSeo(options);
        await writeSeoFiles(artifacts, fileURLToPath(dir), options.files ? { files: options.files } : {});
      },
    },
  };
}
