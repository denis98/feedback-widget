import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    // Agent worktrees under .claude/ hold full repo copies.
    exclude: [...configDefaults.exclude, '.claude/**'],
    setupFiles: ['./test/setup.ts'],
    css: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**'],
    },
  },
  resolve: {
    alias: {
      'modern-screenshot': new URL('./test/__mocks__/modern-screenshot.ts', import.meta.url)
        .pathname,
    },
  },
});
