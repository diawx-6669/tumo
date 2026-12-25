import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { TOKEN_PATTERN } from "../src/config/env.js";
import { ENV_FILE, ROOT } from "../src/utils/paths.js";

/** Спрашивает токен и сохраняет его в .env. С флагом --if-needed молчит, если токен уже есть. */
const ifNeeded = process.argv.includes("--if-needed");
const source = readFileSync(existsSync(ENV_FILE) ? ENV_FILE : join(ROOT, ".env.example"), "utf8");
const current = /^TELEGRAM_BOT_TOKEN=(.*)$/m.exec(source)?.[1]?.trim() ?? "";
if (ifNeeded && TOKEN_PATTERN.test(current)) process.exit(0);

console.log("\n🔑 Токен бота\n   Откройте @BotFather → /mybots → ваш бот → API Token и скопируйте токен.\n   Он сохранится только на этом компьютере, в файле .env.\n");
const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.on("close", () => process.exit(process.exitCode ?? 1));
for (;;) {
  const token = (await rl.question("Вставьте токен и нажмите Enter: ")).trim();
  if (!TOKEN_PATTERN.test(token)) {
    console.log("   Это не похоже на токен. Он выглядит так: 1234567890:AAH…\n");
    continue;
  }
  const line = `TELEGRAM_BOT_TOKEN=${token}`;
  writeFileSync(ENV_FILE, /^TELEGRAM_BOT_TOKEN=.*$/m.test(source) ? source.replace(/^TELEGRAM_BOT_TOKEN=.*$/m, () => line) : `${line}\n${source}`);
  try { chmodSync(ENV_FILE, 0o600); } catch { /* Windows */ }
  console.log("\n✅ Готово, токен сохранён.\n");
  process.exitCode = 0;
  rl.close();
  break;
}
