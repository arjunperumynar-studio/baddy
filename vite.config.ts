import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { serviceWorker } from './build/sw-plugin';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // Relative asset paths, so the build works from any folder (GitHub Pages, a sub-path, file hosting).
  base: './',
  plugins: [serviceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'] },
});
