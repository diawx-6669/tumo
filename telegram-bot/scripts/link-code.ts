import "../src/utils/warnings.js";
import { loadConfig } from "../src/config/env.js";
import { LocalDataProvider } from "../src/providers/local.js";
import { CODE_TTL_MS, LocalLinkGateway } from "../src/services/linking.js";
import { Storage } from "../src/services/storage.js";
import { DATA_DIR } from "../src/utils/paths.js";

const cfg = loadConfig();
if (cfg.dataProvider !== "local") {
  console.error("Включён DATA_PROVIDER=api: коды создаёт сайт, а не эта команда.");
  process.exit(1);
}
const provider = new LocalDataProvider(DATA_DIR, cfg.academicToday);
const arg = (process.argv[2] ?? "").trim().toUpperCase();

if (!arg || arg === "LIST") {
  console.log("\nУченики демо-набора (видно только здесь, в терминале):\n");
  for (const id of provider.listLearnerIds()) {
    const p = await provider.getProfile(id);
    const { overall } = await provider.getAttendance(id);
    console.log(`  ${id}  ${(p.firstName + " " + p.lastName).padEnd(24)} ${String(overall.percent).padStart(3)}%  ${p.accountStatus}${p.stage === "Онбординг" ? "  онбординг" : ""}`);
  }
  console.log("\nСоздать код: npm run link-code -- TA-2023\n");
  process.exit(0);
}
if (!provider.hasLearner(arg)) {
  console.error(`Ученика ${arg} нет в наборе. Список: npm run link-code -- list`);
  process.exit(1);
}
const storage = new Storage();
const { code, expiresAt } = new LocalLinkGateway(storage).issue(arg);
const username = storage.getMeta("bot_username");
const profile = await provider.getProfile(arg);
storage.close();
console.log(`
  ${arg} · ${profile.firstName} ${profile.lastName}

  Код:     ${code}${username ? `\n  Ссылка:  https://t.me/${username}?start=${code.replace("-", "")}` : ""}

  Отправьте код боту. Действует ${CODE_TTL_MS / 60_000} минут, до ${new Date(expiresAt).toLocaleTimeString("ru-RU")}, и только один раз.
`);
