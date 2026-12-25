// Сборка для Vercel: одна функция с сервером и статика в .vercel/output
import { createDecipheriv } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build as bundle } from 'esbuild';
import { build } from 'vite';

const out = '.vercel/output', fn = `${out}/functions/index.func`;
await build();
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });
await bundle({
  entryPoints: ['server/vercel.ts'], outfile: `${fn}/index.mjs`, bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'none',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
cpSync('data', `${fn}/data`, { recursive: true, filter: (f) => !/accounts\.|\.json$|\.png$|\.md$/.test(f) });
// логины лежат в репозитории только зашифрованными, ключ ACCOUNTS_KEY есть только в настройках Vercel
const enc = readFileSync('data/accounts.enc'), key = Buffer.from(process.env.ACCOUNTS_KEY ?? '', 'hex');
const d = createDecipheriv('aes-256-gcm', key, enc.subarray(0, 12)).setAuthTag(enc.subarray(12, 28));
writeFileSync(`${fn}/data/accounts.csv`, Buffer.concat([d.update(enc.subarray(28)), d.final()]));
// страницы отдаёт сервер со своими заголовками защиты, CDN отдаёт только файлы сборки и иконки
cpSync('dist/public', `${out}/static`, { recursive: true, filter: (f) => !f.endsWith('index.html') });
mkdirSync(`${fn}/public`);
cpSync('dist/public/index.html', `${fn}/public/index.html`);
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, regions: ['fra1'], maxDuration: 30, environment: { TRUST_PROXY: '1' } }));
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/(.*)', headers: { 'X-Content-Type-Options': 'nosniff' }, continue: true },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index' },
  ],
}));
