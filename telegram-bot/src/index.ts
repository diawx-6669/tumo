import "./utils/warnings.js";
import { GrammyError, HttpError } from "grammy";
import { createBot, publishBotCard } from "./bot/create.js";
import { ConfigError, loadConfig, TOKEN_PATTERN } from "./config/env.js";
import { announceBot, createProvider } from "./providers/index.js";
import { LinkService } from "./services/linking.js";
import { Storage } from "./services/storage.js";
import { log } from "./utils/log.js";

async function main(): Promise<void> {
  const cfg = loadConfig();
  if (!TOKEN_PATTERN.test(cfg.token)) {
    throw new ConfigError(cfg.token
      ? "Токен в .env выглядит неполным. Скопируйте его из @BotFather целиком или запустите: npm run setup"
      : "Не найден токен бота. Запустите: npm run setup — и вставьте токен от @BotFather");
  }
  const storage = new Storage();
  const { provider, gateway } = createProvider(cfg, storage);
  const { bot, scheduler } = createBot({
    token: cfg.token, provider, storage, links: new LinkService(storage, gateway),
    autoNotifications: cfg.autoNotifications, staticData: process.env.ACADEMIC_DATA !== "live",
  });

  const stop = () => { scheduler.stop(); void bot.stop().finally(() => { storage.close(); process.exit(0); }); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  log.info("Подключаюсь к Telegram…");
  const slow = setTimeout(() => log.warn("Пока нет связи с Telegram. Проверьте интернет, я продолжаю пробовать…"), 8000);
  await bot.init().finally(() => clearTimeout(slow));
  const username = bot.botInfo.username ?? "";
  storage.setMeta("bot_username", username);
  if (cfg.dataProvider === "api") announceBot(cfg, username);
  await publishBotCard(bot).catch((e: unknown) => log.warn(`Меню команд не обновилось: ${String(e)}`));

  await bot.start({
    allowed_updates: ["message", "callback_query"],
    onStart: () => {
      if (cfg.autoNotifications) scheduler.start();
      console.log(`
  ✅ TUMO Qadam Bot работает: https://t.me/${username}
     Данные: ${cfg.dataProvider === "local" ? `локальные файлы, учебная дата ${cfg.academicToday}` : "API сайта"}
     ${cfg.dataProvider === "local" ? "Код для ученика (во втором окне терминала): npm run link-code -- TA-2023" : "Код для ученика: на сайте, Профиль → Telegram"}
     Остановить: Ctrl+C
`);
    },
  });
}

main().catch((e: unknown) => {
  if (e instanceof ConfigError) log.error(e.message);
  else if (e instanceof GrammyError && e.error_code === 401) log.error("Telegram не принял токен. Проверьте его в @BotFather и запустите: npm run setup");
  else if (e instanceof GrammyError && e.error_code === 409) log.error("Этот бот уже запущен в другом окне или на другом компьютере. Оставьте только одну копию.");
  else if (e instanceof HttpError) log.error("Нет связи с Telegram. Проверьте интернет и запустите снова.");
  else log.error("Бот остановлен", e);
  process.exit(1);
});
