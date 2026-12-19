import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { IndexHtmlTransformContext, Plugin } from 'vite';
import type { BuildSeoOptions, SeoArtifacts } from '../types.js';
import { buildSeo } from '../build.js';
import { injectHead } from '../inject.js';
import { formatLint, lintHtml } from '../lint.js';
import { resolveUrl } from '../url.js';
import { monitorReport, pageReport, renderMonitorHtml, type DevPageReport } from '../monitor.js';

export interface SeoPluginOptions extends BuildSeoOptions {
  /** Where to write the files. Defaults to Vite's `build.outDir`. */
  outDir?: string;
  /** Write only these files. Default: all of them. */
  files?: string[];
  /** Serve the files from the dev server. Default true. */
  serve?: boolean;
  /**
   * Add the generated head tags and JSON-LD to `index.html`, in dev and in the
   * build. Only runs when you pass `page`. A title or canonical already in the
   * file is replaced, not duplicated. Default true.
   */
  injectHead?: boolean;
  /**
   * Print the page rules as warnings in the dev server when a page is missing a
   * canonical, a description or something else the audit would flag. Default true.
   */
  lint?: boolean;
  /**
   * Serve a dev-only report of every page the server has checked at
   * `/__seoforge` (JSON) and `/__seoforge/ui` (a page you can look at).
   * Never written to the build. Default true.
   */
  monitor?: boolean;
}

function contentType(name: string): string {
  return name.endsWith('.xml') ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8';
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
  let dev = false;
  let warn: ((message: string) => void) | undefined;
  let info: ((message: string) => void) | undefined;
  const seen = new Set<string>();
  const pages = new Map<string, DevPageReport>();

  const getArtifacts = (): SeoArtifacts => {
    if (!artifacts) artifacts = buildSeo(options);
    return artifacts;
  };

  return {
    name: 'seoforge',
    configResolved(config) {
      root = config.root;
      outDir = options.outDir ?? config.build.outDir;
      dev = config.command === 'serve';
    },
    transformIndexHtml(html, context?: IndexHtmlTransformContext) {
      if (dev && options.lint !== false && warn && !seen.has(html)) {
        seen.add(html);
        const path = context?.path ?? options.page?.url ?? '/';
        const pageUrl = resolveUrl(options.site.url, path);
        const issues = lintHtml(html, { url: pageUrl });
        const report = pageReport(path, pageUrl, issues);
        pages.set(path, report);
        if (issues.length === 0) {
          info?.(`seoforge: ${path} is clean (score ${report.score.total}, grade ${report.score.grade})`);
        } else {
          warn(`seoforge: ${path} has ${issues.length} issue${issues.length === 1 ? '' : 's'} (score ${report.score.total}, grade ${report.score.grade})`);
          for (const line of formatLint(issues)) warn(`seoforge: ${line}`);
        }
      }
      if (options.injectHead === false || !options.page) return html;
      const { head, jsonLd } = getArtifacts();
      return injectHead(html, head, jsonLd);
    },
    configureServer(server) {
      warn = (message: string) => server.config.logger.warn(message);
      info = (message: string) => server.config.logger.info?.(message);
      if (options.serve === false) return;
      server.middlewares.use((request, response, next) => {
        const raw = request.url ?? '';
        const route = raw.split('?')[0]!;
        const path = route.replace(/^\/+/, '');

        if (options.monitor !== false && (route === '/__seoforge' || route === '/__seoforge/ui')) {
          const report = monitorReport([...pages.values()]);
          if (route === '/__seoforge/ui') {
            response.setHeader('content-type', 'text/html; charset=utf-8');
            response.end(renderMonitorHtml(report));
          } else {
            response.setHeader('content-type', 'application/json; charset=utf-8');
            response.end(JSON.stringify(report));
          }
          return;
        }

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
