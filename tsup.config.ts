import { defineConfig } from 'tsup';

// By default modern-screenshot is externalized (npm convention: it is declared
// as a `dependency` and installed by the consumer).
//
// Set BUNDLE_DEPS=1 (npm run build:vendored) to bundle it into a single
// self-contained file for vendoring the widget into other apps.
const bundleDeps = process.env.BUNDLE_DEPS === '1';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
    // No code-splitting → a single self-contained index.{js,cjs}.
    splitting: false,
    external: ['react', 'react-dom', ...(bundleDeps ? [] : ['modern-screenshot'])],
    ...(bundleDeps ? { noExternal: ['modern-screenshot'] } : {}),
    injectStyle: true,
    // Next.js App Router: lets server components (e.g. app/layout.tsx) import it.
    // Do not add `treeshake: true`: rollup would drop this directive.
    banner: { js: '"use client";' },
  },
  // Without "use client", so server code (route handlers) can call them.
  {
    entry: ['src/formatters.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
  },
  // Script-tag bundle with React inlined: window.FeedbackWidget.mount({...}).
  {
    entry: { 'feedback-widget': 'src/standalone.ts' },
    format: ['iife'],
    globalName: 'FeedbackWidget',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    sourcemap: true,
    noExternal: [/.*/],
    define: { 'process.env.NODE_ENV': '"production"' },
  },
]);
