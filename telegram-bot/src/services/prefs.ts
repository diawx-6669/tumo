import type { ApiClient } from "../providers/api.js";
import { DataUnavailableError } from "../providers/types.js";
import type { Storage } from "./storage.js";

/** Включённые категории уведомлений. В режиме api настройки одни на сайт и бота и хранятся на сайте. */
export interface NotifyPrefs {
  get(telegramId: number, subject: string): Promise<Set<string>>;
  set(telegramId: number, subject: string, patch: Record<string, boolean>): Promise<Set<string>>;
}

export class LocalPrefs implements NotifyPrefs {
  constructor(private readonly storage: Storage, private readonly categories: readonly string[]) {}
  async get(telegramId: number): Promise<Set<string>> {
    return new Set(this.categories.filter((c) => this.storage.getNotifyPref(telegramId, c) === true));
  }
  async set(telegramId: number, _subject: string, patch: Record<string, boolean>): Promise<Set<string>> {
    for (const [c, on] of Object.entries(patch)) this.storage.setNotifyPref(telegramId, c, on);
    return this.get(telegramId);
  }
}

export class ApiPrefs implements NotifyPrefs {
  constructor(private readonly client: ApiClient) {}
  private async call(method: "GET" | "PUT", subject: string, body?: unknown): Promise<Set<string>> {
    const { status, data } = await this.client.request<string[]>(method, "/me/notifications", subject, body);
    if (status !== 200 || !data) throw new DataUnavailableError(`API ответил ${status}`);
    return new Set(data);
  }
  get = (_telegramId: number, subject: string) => this.call("GET", subject);
  set = (_telegramId: number, subject: string, patch: Record<string, boolean>) => this.call("PUT", subject, patch);
}
