import { createHash } from "node:crypto";
import type { ApiClient } from "../providers/api.js";
import { AccessRevokedError } from "../providers/types.js";
import { log } from "../utils/log.js";
import type { Storage } from "./storage.js";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * «Взять с собой»: сайт ставит карточку в очередь, бот забирает и отправляет.
 * Токен Telegram остаётся только у бота. «Доставлено» сообщаем после ответа Telegram.
 */
export class Outbox {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private readonly client: ApiClient, private readonly storage: Storage, private readonly send: (telegramId: number, subject: string) => Promise<void>) {}

  start(everyMs: number): void { this.timer = setInterval(() => void this.tick(), everyMs); this.timer.unref(); }
  stop(): void { if (this.timer) clearInterval(this.timer); }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const links = this.storage.listLinks();
      if (!links.length) return;
      const { data } = await this.client.request<{ id: string; subjectHash: string }[]>("GET", "/outbox");
      for (const item of data ?? []) {
        const link = links.find((l) => hash(l.subject) === item.subjectHash);
        let ok = false;
        if (link) {
          const key = `take:${item.id}`;
          // Уже отправляли, но подтверждение сайту потерялось: второй раз не шлём.
          if (!this.storage.claimEvent(link.telegramId, key, Date.now())) ok = true;
          else {
            try { await this.send(link.telegramId, link.subject); ok = true; }
            catch (e) { this.storage.releaseEvent(link.telegramId, key); if (!(e instanceof AccessRevokedError)) log.warn(`Карточка не отправлена: ${String(e)}`); }
          }
        }
        await this.client.request("POST", `/outbox/${encodeURIComponent(item.id)}`, undefined, { ok });
      }
    } catch { /* сайт недоступен: попробуем в следующий раз */ } finally { this.running = false; }
  }
}
