import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = join(root, '.data');
const lan = process.argv.includes('--lan');
if (process.argv.includes('--reset')) {
  rmSync(stateDir, { recursive: true, force: true });
  console.log('Пароли и ссылки сброшены к начальным.');
}

const publicDir = join(root, 'dist', 'public');
const app = await createApp({ dataDir: join(root, 'data'), stateDir, publicDir: existsSync(publicDir) ? publicDir : undefined }).catch((e: Error) => {
  console.error(`Не удалось запустить: ${e.message}`);
  process.exit(1);
});
const first = Number(process.env.PORT) || 4173;

const listen = (port: number) => {
  const server = app.listen(port, lan ? '0.0.0.0' : '127.0.0.1', (err?: Error) => {
    if (err) {
      if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE' && port < first + 10 && !process.env.PORT) return void listen(port + 1);
      console.error(`Не удалось занять порт ${port}: ${err.message}`);
      process.exit(1);
    }
    console.log(`\n  TUMO Qadam работает: http://localhost:${port}\n`);
    if (lan) {
      for (const n of Object.values(networkInterfaces()).flat()) if (n && n.family === 'IPv4' && !n.internal) console.log(`  С телефона в той же сети: http://${n.address}:${port}`);
    }
    console.log('  Остановить: Ctrl + C\n');
    if (process.argv.includes('--open')) {
      const url = `http://localhost:${port}`;
      const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
      spawn(cmd as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
    }
  });
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => { server.close(); process.exit(0); });
};
listen(first);
