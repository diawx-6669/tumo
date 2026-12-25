/** Только локальная демонстрация. Эту точку входа не подключаем к сайту и Vercel. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app';
import { loadData } from '../server/data';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'data');
const stateDir = mkdtempSync(join(tmpdir(), 'qadam-wa-demo-'));
process.once('exit', () => rmSync(stateDir, { recursive: true, force: true }));
process.env.WA_MODE = 'demo';
const app = await createApp({ dataDir, stateDir, publicDir: join(root, 'dist/public') });
const server = app.listen(0, '127.0.0.1');
await new Promise<void>((done, fail) => {
  server.once('listening', done);
  server.once('error', fail);
});
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.once(sig, () => {
    server.close();
    process.exit(0);
  });

async function prepare() {
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const account = loadData(dataDir).accounts.find((a) => a.learnerId === 'TA-2023');
  if (!account) throw Error('Нет демопрофиля TA-2023');
  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    fetch(origin + path, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const login = await post('/api/login', { username: account.username, password: account.password });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  if (!cookie || !login.ok) throw Error('Не удалось войти в демопрофиль');
  const { csrf } = (await login.json()) as { csrf: string };
  const link = await post(
    '/api/shares',
    {
      label: 'WhatsApp Demo',
      hours: 168,
      pin: null,
      sections: { progress: true, attendance: true, schedule: false, coach: false },
    },
    { cookie, 'x-csrf-token': csrf },
  );
  if (!link.ok) throw Error('Не удалось создать временную ссылку');
  const { url } = (await link.json()) as { url: string };
  if (!url.startsWith(origin + '/family#') || !/^[\w-]+$/.test(url.split('#')[1]))
    throw Error('Ошибка локального адреса');
  await post('/api/logout', {}, { cookie, 'x-csrf-token': csrf });
  return url;
}
try {
  const url = await prepare();
  console.log('\nQadam · WhatsApp · локальное демо\nОткройте блок WhatsApp в сводке и нажмите «Запустить демо».');
  console.log(
    'Если браузер не открылся, скопируйте эту временную ссылку на этом компьютере. Не пересылайте её.\n' + url,
  );
  console.log('Сообщения остаются внутри демо. Завершить и удалить временные настройки — Ctrl+C.');
  if (!process.argv.includes('--no-open')) {
    const win = process.platform === 'win32';
    const command = win ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(command, win ? ['url.dll,FileProtocolHandler', url] : [url], { stdio: 'ignore', detached: true })
      .on('error', () => {})
      .unref();
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Ошибка запуска');
  server.close();
  process.exitCode = 1;
}
