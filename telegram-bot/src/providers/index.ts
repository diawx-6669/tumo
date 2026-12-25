import type { AppConfig } from "../config/env.js";
import { ApiLinkGateway, LocalLinkGateway, type LinkGateway } from "../services/linking.js";
import type { Storage } from "../services/storage.js";
import { DATA_DIR } from "../utils/paths.js";
import { ApiClient, ApiDataProvider } from "./api.js";
import { LocalDataProvider } from "./local.js";
import type { DataProvider } from "./types.js";

/** Единственное место, где выбирается источник данных. */
export function createProvider(cfg: AppConfig, storage: Storage): { provider: DataProvider; gateway: LinkGateway } {
  if (cfg.dataProvider === "api") {
    const client = new ApiClient(cfg.apiBaseUrl, cfg.apiServiceKey);
    return { provider: new ApiDataProvider(client), gateway: new ApiLinkGateway(client) };
  }
  return { provider: new LocalDataProvider(DATA_DIR, cfg.academicToday), gateway: new LocalLinkGateway(storage) };
}

/** Сообщаем сайту имя бота, чтобы он показал готовую ссылку. Повторяем: сайт мог перезапуститься. */
export function announceBot(cfg: AppConfig, username: string): void {
  const client = new ApiClient(cfg.apiBaseUrl, cfg.apiServiceKey);
  const send = () => void client.request("PUT", "/bot", undefined, { username }).catch(() => undefined);
  send();
  setInterval(send, 60_000).unref();
}
