import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  resolve: { alias: { '@shared': resolve(import.meta.dirname, 'shared') } },
  build: { outDir: '../dist/public', emptyOutDir: true, target: ['es2022', 'safari15'], chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: { '^/api/': { target: 'http://127.0.0.1:4173', changeOrigin: false } } },
  test: { root: '.', include: ['tests/**/*.test.{ts,tsx}'], testTimeout: 20000 },
});
