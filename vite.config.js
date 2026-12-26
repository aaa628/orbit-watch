import { defineConfig } from 'vite';
// Relative paths, so the built site works from any folder or subdomain.
export default defineConfig({ base: './', worker: { format: 'es' }, build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 } });
