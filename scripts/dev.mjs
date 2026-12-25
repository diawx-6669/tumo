// Сервер и клиент вместе с перезагрузкой при изменениях: http://127.0.0.1:5173
import { spawn } from 'node:child_process';
const run = (cmd, args, env = {}) => spawn(process.execPath, [cmd, ...args], { stdio: 'inherit', env: { ...process.env, ...env } });
const kids = [run('node_modules/tsx/dist/cli.mjs', ['watch', '--clear-screen=false', 'server/index.ts'], { PORT: '4173' }), run('node_modules/vite/bin/vite.js', [])];
const stop = () => { for (const k of kids) k.kill(); process.exit(); };
for (const k of kids) k.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
