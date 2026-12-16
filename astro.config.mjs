// @ts-check
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

const base = '/eventito';

/**
 * Writes dist/puerta/sw.js with the list of files the door app needs to open offline.
 * @returns {import('astro').AstroIntegration}
 */
function doorServiceWorker() {
  return {
    name: 'door-service-worker',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const assets = (await readdir(new URL('_astro/', dir)))
          .filter((file) => /\.(js|css)$/.test(file))
          .sort();
        const urls = [`${base}/puerta/`, ...assets.map((file) => `${base}/_astro/${file}`)];
        const html = await readFile(new URL('puerta/index.html', dir));
        const template = await readFile(new URL('./src/sw/door-sw.js', import.meta.url), 'utf8');
        const version = createHash('sha256')
          .update(html)
          .update(template)
          .update(urls.join('\n'))
          .digest('hex')
          .slice(0, 12);
        await writeFile(
          new URL('puerta/sw.js', dir),
          template.replace('__VERSION__', version).replace('__URLS__', JSON.stringify(urls)),
        );
      },
    },
  };
}

export default defineConfig({
  site: 'https://neoraptor.github.io',
  base,
  output: 'static',
  integrations: [doorServiceWorker()],
  vite: {
    plugins: [tailwindcss()],
  },
});
