import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { BuildSeoOptions, SeoArtifacts } from '../types.js';
import { buildSeo } from '../build.js';

export interface SeoPluginOptions extends BuildSeoOptions {
  /** Where to write the files. Defaults to Vite's `build.outDir`. */
  outDir?: string;
  /** Write only these files. Default: all of them. */
  files?: string[];
  /** Serve the files from the dev server. Default true. */
  serve?: boolean;
}

const CONTENT_TYPES: Record<string, string> = {
  xml: 'application/xml; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
};

function contentType(name: string): string {
  const extension = name.split('.').pop() ?? '';
  return CONTENT_TYPES[extension] ?? 'text/plain; charset=utf-8';
}

/**
 * Vite plugin: generates sitemap, robots.txt and llms.txt on `closeBundle`, and
 * serves the same content in dev so the routes exist while you work.
 *
 * ```ts
 * import { seoPlugin } from 'seoforge/vite';
 * export default defineConfig({ plugins: [seoPlugin({ site, routes })] });
 * ```
 */
export function seoPlugin(options: SeoPluginOptions): Plugin {
  let root = process.cwd();
  let outDir = 'dist';
  let artifacts: SeoArtifacts | undefined;

  const getArtifacts = (): SeoArtifacts => {
    if (!artifacts) artifacts = buildSeo(options);
    return artifacts;
  };

  return {
    name: 'seoforge',
    apply: () => true,
    configResolved(config) {
      root = config.root;
      outDir = options.outDir ?? config.build.outDir;
    },
    configureServer(server) {
      if (options.serve === false) return;
      server.middlewares.use((request, response, next) => {
        const raw = request.url ?? '';
        const path = raw.split('?')[0]?.replace(/^\/+/, '') ?? '';
        const files = getArtifacts().files;
        if (!path || !(path in files)) {
          next();
          return;
        }
        response.setHeader('content-type', contentType(path));
        response.end(files[path]);
      });
    },
    async closeBundle() {
      const { files } = getArtifacts();
      const target = resolve(root, outDir);
      for (const [name, contents] of Object.entries(files)) {
        if (options.files && !options.files.includes(name)) continue;
        const file = join(target, name);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, contents, 'utf8');
      }
    },
  };
}

export default seoPlugin;
