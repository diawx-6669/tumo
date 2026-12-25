import "../src/utils/warnings.js";
import { loadConfig, TOKEN_PATTERN } from "../src/config/env.js";
import { createProvider } from "../src/providers/index.js";
import { dictionaries } from "../src/locales/index.js";
import { ImageService } from "../src/services/images.js";
import { Storage } from "../src/services/storage.js";
import { redact } from "../src/utils/log.js";

/** Проверяет готовность к запуску. Токен на экран не выводится. */
let failed = false;
const check = async (name: string, fn: () => Promise<string>) => {
  try { console.log(`✅ ${name}: ${await fn()}`); } catch (e) { failed = true; console.log(`❌ ${name}: ${redact(e instanceof Error ? e.message : e)}`); }
};
const cfg = loadConfig();
await check("Node.js", async () => process.version);
const storage = new Storage();
await check("База состояния", async () => { storage.setMeta("doctor", String(Date.now())); return "запись работает"; });
await check("Данные", async () => { const r = await createProvider(cfg, storage).provider.getRooms(); return `${cfg.dataProvider}, помещений: ${r.length}`; });
await check("Подсветка карты", async () => {
  const { provider } = createProvider(cfg, storage);
  const p = await new ImageService().floorMap(3, await provider.getRoom("9"), "ru", dictionaries.ru);
  if (!p.highlighted) throw new Error("недоступна, будет показана исходная схема");
  return `${Math.round(p.data.length / 1024)} КБ`;
});
await check("Токен и связь с Telegram", async () => {
  if (!TOKEN_PATTERN.test(cfg.token)) throw new Error("токен не задан, запустите npm run setup");
  const r = await fetch(`https://api.telegram.org/bot${cfg.token}/getMe`, { signal: AbortSignal.timeout(10_000) })
    .catch(() => { throw new Error("нет связи с api.telegram.org"); });
  const body = (await r.json()) as { ok: boolean; result?: { username: string } };
  if (!body.ok) throw new Error("Telegram не принял токен");
  return `@${body.result!.username}`;
});
storage.close();
process.exit(failed ? 1 : 0);
