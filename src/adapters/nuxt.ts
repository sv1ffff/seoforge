import { writeSeoFiles } from './node.js';
import { buildSeo } from '../build.js';
import type { BuildSeoOptions } from '../types.js';

/** The part of the Nitro instance the module needs. */
export interface NitroLike {
  options: { output: { publicDir: string } };
}

/** The part of the Nuxt instance the module needs. */
export interface NuxtLike {
  hook(name: 'nitro:build:public-assets', handler: (nitro: NitroLike) => Promise<void>): void;
}

export type NuxtInlineModule = (moduleOptions: unknown, nuxt: NuxtLike) => void;

/**
 * A Nuxt module, as an inline module function:
 *
 * ```ts
 * // nuxt.config.ts
 * import { seoModule } from 'seoforge/nuxt';
 * export default defineNuxtConfig({ modules: [seoModule(seoConfig)] });
 * ```
 *
 * It hooks Nitro's `nitro:build:public-assets`, which runs once the public
 * assets are in place, and writes the four files into the output directory.
 */
export function seoModule(config: BuildSeoOptions & { files?: string[] }): NuxtInlineModule {
  return (_moduleOptions, nuxt) => {
    nuxt.hook('nitro:build:public-assets', async (nitro) => {
      const artifacts = buildSeo(config);
      await writeSeoFiles(artifacts, nitro.options.output.publicDir, config.files ? { files: config.files } : {});
    });
  };
}
