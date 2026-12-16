// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://neoraptor.github.io',
  base: '/eventito',
  output: 'static',
  vite: {
    plugins: [tailwindcss()],
  },
});
