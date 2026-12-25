import { config as loadDotenv } from "dotenv";
import { ENV_FILE } from "../utils/paths.js";

export const TIME_ZONE = "Asia/Almaty";
export const TOKEN_PATTERN = /^\d{6,}:[A-Za-z0-9_-]{30,}$/;

export interface AppConfig {
  token: string;
  dataProvider: "local" | "api";
  academicToday: string;
  autoNotifications: boolean;
  apiBaseUrl: string;
  apiServiceKey: string;
  /** Адрес сайта для кнопок «Открыть на сайте». Пусто — кнопок нет. */
  siteUrl: string;
}

/** Ошибка настройки: показываем человеку текст без стека. */
export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, readFile = true): AppConfig {
  if (readFile) loadDotenv({ path: ENV_FILE, quiet: true });
  const dataProvider = (env.DATA_PROVIDER || "local").trim();
  if (dataProvider !== "local" && dataProvider !== "api") {
    throw new ConfigError("DATA_PROVIDER должен быть local или api");
  }
  const academicToday = (env.ACADEMIC_TODAY || "2026-12-22").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(academicToday)) {
    throw new ConfigError("ACADEMIC_TODAY должен быть датой вида 2026-12-22");
  }
  const cfg: AppConfig = {
    token: (env.TELEGRAM_BOT_TOKEN || "").trim(),
    dataProvider,
    academicToday,
    autoNotifications: (env.AUTO_NOTIFICATIONS || "on").trim() !== "off",
    apiBaseUrl: (env.API_BASE_URL || "").trim().replace(/\/+$/, ""),
    apiServiceKey: (env.API_SERVICE_KEY || "").trim(),
    siteUrl: dataProvider === "api" ? (env.SITE_URL || env.API_BASE_URL || "").trim().replace(/\/+$/, "") : "",
  };
  if (dataProvider === "api") {
    if (!cfg.apiBaseUrl || !cfg.apiServiceKey) {
      throw new ConfigError("Для DATA_PROVIDER=api заполните API_BASE_URL и API_SERVICE_KEY в .env");
    }
    const url = new URL(cfg.apiBaseUrl);
    const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !isLocal) {
      throw new ConfigError("API_BASE_URL должен начинаться с https:// (http разрешён только для localhost)");
    }
  }
  return cfg;
}
