// Ищет секреты в файлах, которые пойдут в архив. Печатает только имя файла и вид находки, сам секрет никогда
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const NAMES = [[/^\.env/, 'файл .env'], [/^state\.json/, 'сохранённые сессии и ссылки'], [/\.log$/, 'лог'], [/\.(pem|key|p12|enc)$/, 'ключ'], [/\.(bak|sqlite3?|db)$/, 'копия или база']];
const TEXT = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'приватный ключ'], [/\b\d{8,10}:AA[\w-]{33}\b/, 'Telegram Bot Token'], [/\bGOCSPX-[\w-]{20,}/, 'Google Client Secret'],
  [/\bAIza[\w-]{35}\b/, 'ключ Google API'], [/\bsk-[\w-]{20,}/, 'ключ API'], [/\bgh[pousr]_\w{30,}/, 'токен GitHub'], [/\bAKIA[A-Z\d]{16}\b/, 'ключ AWS'],
  [/\bvercel_blob_rw_\w{10,}/, 'токен Vercel Blob'], [/\b(ACCOUNTS_KEY|SMTP_PASS\w*|BOT_TOKEN|CLIENT_SECRET)\s*[=:]\s*['"]?[\w+/=-]{12,}/, 'значение секрета'], [/\/family#[\w-]{43}\b/, 'действующая ссылка родителя'],
];
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => walk(join(p, f))) : [p]);
export const findSecrets = (paths) => paths.flatMap(walk).flatMap((file) => {
  const byName = NAMES.filter(([re]) => re.test(basename(file)));
  const body = /\.(png|jpe?g|woff2?|mp4|ico)$/.test(file) ? '' : readFileSync(file, 'utf8');
  return [...byName, ...TEXT.filter(([re]) => re.test(body))].map(([, what]) => `${file}: ${what}`);
});
if (process.argv[1]?.endsWith('secrets.mjs')) {
  const found = findSecrets(process.argv.slice(2));
  if (found.length) { console.error(`Сборка остановлена, в архив попали бы секреты:\n${found.join('\n')}`); process.exit(1); }
  console.log('Секретов в архиве нет');
}
