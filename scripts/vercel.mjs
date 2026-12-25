// Сборка для Vercel: одна функция с сервером и статика в .vercel/output
import assert from 'node:assert/strict';
import { createDecipheriv } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { del } from '@vercel/blob';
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

// самопроверка на настоящем хранилище: две копии сервера, отдельный файл состояния. Упала — версия не выкладывается
if (process.env.BLOB_READ_WRITE_TOKEN) {
  process.env.STATE_FILE = `check-${Date.now()}.json`;
  const [a, b] = await Promise.all(['a', 'b'].map(async (x) => {
    const { default: handler } = await import(`${pathToFileURL(resolve(fn, 'index.mjs'))}?${x}`);
    const s = createServer(handler).listen(0, '127.0.0.1');
    await new Promise((r) => s.once('listening', r));
    return `http://127.0.0.1:${s.address().port}/api`;
  }));
  const call = async (url, method, body, h = {}) => {
    const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...h }, body: body && JSON.stringify(body) });
    return { status: r.status, json: await r.json(), cookie: r.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const [, username, password] = readFileSync(`${fn}/data/accounts.csv`, 'utf8').split(/\r?\n/)[1].split(',');
  try {
    await call(`${a}/me`, 'GET');
    const me = await call(`${a}/login`, 'POST', { username, password });
    assert.equal(me.status, 200, 'вход');
    const h = { cookie: me.cookie, 'x-csrf-token': me.json.csrf };
    assert.equal((await call(`${b}/me`, 'GET', undefined, h)).status, 200, 'вход виден второй копии');
    const s = await call(`${b}/shares`, 'POST', { label: 'check', sections: { progress: true, attendance: true, schedule: true, coach: true }, hours: 1, pin: null }, h);
    assert.equal(s.status, 201, 'ссылка создана');
    const mom = await call(`${a}/parent/open`, 'POST', { token: s.json.url.split('#')[1] });
    assert.equal(mom.json.children?.[0].ok, true, 'родитель открыл');
    assert.equal((await call(`${a}/shares/${s.json.share.id}`, 'DELETE', undefined, h)).status, 200, 'отзыв');
    assert.equal((await call(`${b}/parent/summary`, 'GET', undefined, { cookie: mom.cookie })).json.children[0].ok, false, 'отзыв виден второй копии');
    console.log('Самопроверка: вход, ссылка и отзыв работают на двух копиях с общим хранилищем');
  } finally { await del(process.env.STATE_FILE); }
  process.exit();
}
