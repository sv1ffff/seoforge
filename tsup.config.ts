import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    node: 'src/adapters/node.ts',
    next: 'src/adapters/next.ts',
    vite: 'src/adapters/vite.ts',
    cli: 'src/cli.ts',
    bin: 'src/bin.ts',
    http: 'src/http.ts',
    astro: 'src/adapters/astro.ts',
    nuxt: 'src/adapters/nuxt.ts',
    og: 'src/og/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'node18',
  outExtension({ format }) {
    return { js: format === 'cjs' ? '.cjs' : '.js' };
  },
});
