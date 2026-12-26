import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/** Files the app never needs offline (iOS reads the launch images itself, once). */
const NOT_PRECACHED = [/^splash\//, /\.map$/, /^\.nojekyll$/, /^404\.html$/];

function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? listFiles(join(dir, entry.name), `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`],
  );
}

/**
 * Emits sw.js with the exact list of built files and a version derived from
 * their contents, so every deploy installs a fresh, complete offline cache.
 */
function serviceWorker(): Plugin {
  const root = import.meta.dirname;
  return {
    name: 'balance-service-worker',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const publicDir = resolve(root, 'public');
        const publicFiles = listFiles(publicDir);
        const files = [...new Set([...Object.keys(bundle), ...publicFiles, 'index.html'])]
          .filter((file) => !NOT_PRECACHED.some((pattern) => pattern.test(file)))
          .sort();

        const hash = createHash('sha256');
        for (const [name, output] of Object.entries(bundle)) {
          hash.update(name).update(output.type === 'chunk' ? output.code : output.source);
        }
        for (const file of publicFiles) hash.update(file).update(readFileSync(join(publicDir, file)));

        const template = readFileSync(resolve(root, 'src/sw.template.js'), 'utf8');
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template
            .replace('__VERSION__', hash.digest('hex').slice(0, 12))
            .replace('__PRECACHE__', JSON.stringify(files)),
        });
      },
    },
  };
}

export default defineConfig({
  // Relative URLs: the same build works at username.github.io/any-repo/ and on Vercel.
  base: './',
  plugins: [react(), tailwindcss(), serviceWorker()],
  build: { target: ['es2022', 'safari17'] },
  server: { port: 5173, strictPort: false },
});
