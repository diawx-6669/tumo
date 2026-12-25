// dist/server.mjs — сервер одним файлом без node_modules, dist/public — клиент
import { build as bundle } from 'esbuild';
import { build } from 'vite';
await build();
await bundle({
  entryPoints: { server: 'server/index.ts', 'whatsapp-demo': 'scripts/whatsapp-demo.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', format: 'esm', target: 'node18', minify: false, legalComments: 'none',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
console.log('Готово: node dist/server.mjs');
