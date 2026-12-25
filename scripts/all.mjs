/* Сайт и Telegram-бот вместе: npm run dev:all (с перезагрузкой при изменениях — добавьте -- --watch).
   Сайт запускается первым и не зависит от бота: нет токена, старый Node.js или нет интернета — кабинет всё равно работает. */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), bot = join(root, 'telegram-bot'), info = join(root, '.data', 'bot.json');
const watch = process.argv.includes('--watch'), open = process.argv.includes('--open');
const say = (s) => console.log(`\n  ${s}`);
const npm = (args, cwd) => spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
const node = (args, cwd = root) => spawnSync(process.execPath, args, { cwd, stdio: 'inherit' }).status === 0;

const kids = new Set();
let stopping = false;
const stop = (code = 0) => { if (stopping) return; stopping = true; for (const k of kids) k.kill('SIGTERM'); setTimeout(() => process.exit(code), 400); };
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop());
const run = (args, cwd, env, onExit) => {
  const k = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  kids.add(k);
  k.on('exit', (code) => { kids.delete(k); if (!stopping) onExit(code); });
};

// 1. Сайт. В архиве для жюри он уже собран, в папке разработчика собираем заново: старая сборка не знает про бота
const haveKit = existsSync(join(root, 'node_modules', 'vite'));
if (!haveKit && (watch || !existsSync(join(root, 'dist', 'server.mjs')))) { say('Первая установка сайта…'); if (!npm(['ci', '--no-audit', '--no-fund'], root)) process.exit(1); }
if (!watch && existsSync(join(root, 'node_modules', 'vite')) && !node(['scripts/build.mjs'])) process.exit(1);
const started = Date.now();
run(watch ? ['scripts/dev.mjs'] : ['dist/server.mjs'], root, {}, (code) => { say('Сайт остановлен.'); stop(code ?? 1); });
let site = null;
for (let i = 0; i < 100 && !site; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try {
    if (statSync(info).mtimeMs < started - 1000) continue;
    const j = JSON.parse(readFileSync(info, 'utf8'));
    await fetch(`${j.url}/api/me`); site = j;
  } catch { /* ещё запускается */ }
}
if (!site) { say('Сайт не ответил за 20 секунд. Бот не запускаю.'); }
else {
  const page = watch ? 'http://127.0.0.1:5173' : site.url;
  if (open) { const [c, a] = process.platform === 'darwin' ? ['open', [page]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', page]] : ['xdg-open', [page]]; spawn(c, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); }
  startBot(page);
}

// 2. Бот. Любая причина его отсутствия — сообщение, а не остановка сайта
function startBot(page) {
  const only = `Сайт работает без бота: ${page}`;
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!existsSync(join(bot, 'package.json'))) return say(`Папки telegram-bot нет. ${only}`);
  if (major < 22 || (major === 22 && minor < 13)) return say(`Боту нужен Node.js 22.13 или новее (сейчас ${process.version}): https://nodejs.org\n  ${only}`);
  if (!existsSync(join(bot, 'node_modules', '.package-lock.json'))) { say('Первая установка бота, около минуты…'); if (!npm(['ci', '--no-audit', '--no-fund'], bot)) return say(`Не получилось установить бота, проверьте интернет. ${only}`); }
  const tsx = join('node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!node([tsx, 'scripts/setup.ts', '--if-needed', '--optional'], bot)) return say(`Токена бота нет. ${only}`);
  const env = { DATA_PROVIDER: 'api', API_BASE_URL: site.url, API_SERVICE_KEY: site.key, SITE_URL: page };
  let tries = 0;
  const go = () => run([tsx, 'src/index.ts'], bot, env, () => {
    if (++tries > 3) return say(`Бот не запустился, причина выше. ${only}`);
    say(`Бот остановился, пробую ещё раз через 10 секунд. ${only}`);
    setTimeout(() => { if (!stopping) go(); }, 10_000);
  });
  go();
}
