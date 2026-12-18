import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: 'src/web',
  plugins: [svelte({ configFile: r('./svelte.config.js') })],
  resolve: {
    alias: {
      '@server': r('./src/server'),
      '@shared': r('./src/shared'),
      '@web': r('./src/web'),
    },
  },
  build: { outDir: r('./dist'), emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8787' },
  },
});
