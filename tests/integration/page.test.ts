import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../../server/app';

const pub = mkdtempSync(join(tmpdir(), 'qadam-pub-'));
/** Как на Vercel: у каждой сборки та же дата файла, а длина не меняется, потому что имена сборок одной длины */
const publish = (name: string) => { const f = join(pub, 'index.html'); writeFileSync(f, `<script src="/assets/index-${name}.js"></script>`); utimesSync(f, 1540000000, 1540000000); };
let base = '', close = () => {};
beforeAll(async () => {
  publish('AAAAAAAA');
  const app = await createApp({ dataDir: 'data', stateDir: mkdtempSync(join(tmpdir(), 'qadam-')), publicDir: pub, scryptN: 1024 });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => { server.close(); };
});
afterAll(() => close());

it.each(['/', '/family'])('после новой сборки %s не отвечает «ничего не изменилось»', async (path) => {
  publish('AAAAAAAA');
  const first = await fetch(base + path);
  expect(await first.text()).toContain('AAAAAAAA');
  publish('BBBBBBBB');
  // метки прошлого визита, в том числе те, что уже лежат в браузерах. max-age=0 как у браузера: иначе fetch сам просит no-cache
  for (const etag of [first.headers.get('etag'), 'W/"2f-1668f272800"', 'W/"2e7-1668f272800"']) {
    const again = await fetch(base + path, { headers: { ...(etag ? { 'if-none-match': etag } : {}), 'if-modified-since': 'Sat, 20 Oct 2018 01:46:40 GMT', 'cache-control': 'max-age=0' } });
    expect(again.status).toBe(200);
    expect(await again.text()).toContain('BBBBBBBB');
  }
});
