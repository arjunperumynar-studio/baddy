/**
 * Vite plugin that writes dist/sw.js after the build: a service worker that
 * pre-caches every file of the build on first visit, so the game runs with no
 * network afterwards. The models (models/*.glb) are left out: they are large and a match needs
 * only some, so they are cached when first used instead, in a cache of their own that outlives app
 * updates until a model changes. The help page's clips (help/*.mp4) are kept the same way.
 *
 * The cache name carries a hash of the file list and contents, so a new build
 * installs a fresh cache and removes the old one.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function serviceWorker(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'baddy-sw',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    closeBundle() {
      const outDir = join(config.root, config.build.outDir);
      const files = walk(outDir)
        .map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !/^(models\/.*\.glb|help\/.*\.mp4)$/.test(f))
        .sort();
      const folderHash = (dir: string) => {
        const h = createHash('sha256');
        for (const f of walk(join(outDir, dir)).sort()) h.update(relative(outDir, f)).update(readFileSync(f));
        return h.digest('hex').slice(0, 12);
      };
      const template = readFileSync(join(config.root, 'build/sw-template.js'), 'utf8');
      const hash = createHash('sha256').update(template);
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const sw = template
        .replace('__VERSION__', version)
        .replace('__MODELS__', folderHash('models'))
        .replace('__HELP__', folderHash('help'))
        .replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)], null, 2));
      writeFileSync(join(outDir, 'sw.js'), sw);
      config.logger.info(`sw.js: ${files.length} files pre-cached, version ${version}`);
    },
  };
}
