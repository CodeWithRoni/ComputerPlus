import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { proxy: { '/api': process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001' } },
  build: { rollupOptions: { input: { shop: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin.html') } } }
});
