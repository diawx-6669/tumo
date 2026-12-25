import { mkdtempSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { createApp, type Remote } from '../../server/app';

/* Vercel может поднять несколько копий сервера. У них общее только хранилище */
let text: string | null = null, version = 0, writes = 0;
const storage = (): Remote => {
  let seen = 0;
  return {
    async load() { seen = version; return text; },
    async save(t) { if (seen !== version) return false; text = t; seen = ++version; writes++; return true; },
  };
};
const servers: Server[] = [];
const copy = async (remote = storage()) => {
  const app = await createApp({ dataDir: 'data', stateDir: mkdtempSync(join(tmpdir(), 'qadam-')), scryptN: 1024, remote });
  const s = app.listen(0, '127.0.0.1'); servers.push(s);
  await new Promise((r) => s.once('listening', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
afterAll(() => servers.forEach((s) => s.close()));
const [, user, pass] = readFileSync('data/accounts.csv', 'utf8').split(/\r?\n/).find((l) => l.startsWith('TA-2023'))!.split(',');
const send = (url: string, method: string, body?: unknown, h: Record<string, string> = {}) => fetch(url, { method, headers: { 'content-type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined });
const cookieOf = (r: Response) => r.headers.getSetCookie()[0]!.split(';')[0]!;

it('вход, ссылка и отзыв видны на другой копии сервера, просмотры ничего не пишут', async () => {
  const a = await copy(), b = await copy();
  const login = await send(`${a}/api/login`, 'POST', { username: user, password: pass });
  const h = { cookie: cookieOf(login), 'x-csrf-token': (await login.json()).csrf };
  expect((await send(`${b}/api/me`, 'GET', undefined, h)).status).toBe(200);
  const s = await (await send(`${b}/api/shares`, 'POST', { label: 'Мама', sections: { progress: true, attendance: true, schedule: false, coach: false }, hours: 24, pin: null }, h)).json();
  const mom = { cookie: cookieOf(await send(`${a}/api/parent/open`, 'POST', { token: s.url.split('#')[1] })) };
  const before = writes;
  for (const x of [a, b, a]) expect((await (await send(`${x}/api/parent/summary`, 'GET', undefined, mom)).json()).children[0].ok).toBe(true);
  expect(writes).toBe(before);
  await send(`${a}/api/shares/${s.share.id}`, 'DELETE', undefined, h);
  expect((await (await send(`${b}/api/parent/summary`, 'GET', undefined, mom)).json()).children[0]).toMatchObject({ ok: false, reason: 'SHARE_REVOKED' });
  await send(`${b}/api/logout`, 'POST', undefined, h);
  expect((await send(`${a}/api/me`, 'GET', undefined, h)).status).toBe(401);
});
it('запись не удалась: вход не выдаётся, следующий запрос не зависает', async () => {
  const real = storage(); let broken = false;
  const url = await copy({ load: () => real.load(), save: async (t) => !broken && real.save(t) });
  broken = true;
  const r = await send(`${url}/api/login`, 'POST', { username: user, password: pass });
  expect([r.status, r.headers.getSetCookie().length]).toEqual([500, 0]);
  broken = false;
  expect((await Promise.all([1, 2, 3].map(() => send(`${url}/api/login`, 'POST', { username: user, password: pass })))).map((x) => x.status)).toEqual([200, 200, 200]);
});
