import { createHmac, randomBytes, randomInt } from "node:crypto";
import type { ApiClient } from "../providers/api.js";
import { DataUnavailableError } from "../providers/types.js";
import type { Storage } from "./storage.js";

export const CODE_TTL_MS = 5 * 60_000;
export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MS = 15 * 60_000;
// Без похожих символов: нет 0/O, 1/I.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8; // 32^8 ≈ 10^12 вариантов

/** Похоже ли сообщение на код. Возвращает нормализованный вид ABCD-EFGH или null. */
export function normalizeCode(text: string): string | null {
  const raw = text.trim().toUpperCase().replace(/[\s-]/g, "");
  return raw.length === CODE_LENGTH && [...raw].every((c) => ALPHABET.includes(c))
    ? `${raw.slice(0, 4)}-${raw.slice(4)}` : null;
}

/** Токен из ссылки t.me/<бот>?start=…, которую выдал сайт. */
export const isLinkToken = (text: string): boolean => /^[A-Za-z0-9_-]{43}$/.test(text);

export interface Linked { subject: string; target: string | null }
/** Чей профиль откроется и отключится ли прежний Telegram. */
export interface Peek { name: string; replaces: boolean }

/** Меняет одноразовый код на идентификатор привязки. */
export interface LinkGateway {
  consume(code: string, telegramId: number): Promise<Linked | null>;
  /** Только сайт: показать имя до привязки. Код при этом не гасится. */
  peek?(code: string, telegramId: number): Promise<Peek | null>;
  revoke(subject: string): Promise<void>;
}

export class LocalLinkGateway implements LinkGateway {
  constructor(private readonly storage: Storage, private readonly now: () => number = Date.now) {}

  private hash(code: string): string {
    // Ключ хеша свой у каждой установки: сам код в базе не хранится.
    let pepper = this.storage.getMeta("code_pepper");
    if (!pepper) {
      this.storage.db.prepare("INSERT OR IGNORE INTO meta VALUES ('code_pepper', ?)").run(randomBytes(32).toString("hex"));
      pepper = this.storage.getMeta("code_pepper")!;
    }
    return createHmac("sha256", pepper).update(code).digest("hex");
  }

  /** Вызывается только локальным CLI. Новый код отменяет прежние коды этого ученика. */
  issue(subject: string): { code: string; expiresAt: number } {
    const raw = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const expiresAt = this.now() + CODE_TTL_MS;
    const hash = this.hash(code);
    this.storage.transaction(() => {
      this.storage.db.prepare("DELETE FROM codes WHERE subject = ? OR expires_at < ?").run(subject, this.now());
      this.storage.db.prepare("INSERT INTO codes VALUES (?, ?, ?, NULL)").run(hash, subject, expiresAt);
    });
    return { code, expiresAt };
  }

  async consume(code: string): Promise<Linked | null> {
    // Один UPDATE: два одновременных запроса не смогут использовать код дважды.
    const row = this.storage.db.prepare(
      "UPDATE codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING subject",
    ).get(this.now(), this.hash(code), this.now()) as { subject: string } | undefined;
    return row ? { subject: row.subject, target: null } : null;
  }

  async revoke(): Promise<void> { /* локальная привязка живёт только в Storage */ }
}

export class ApiLinkGateway implements LinkGateway {
  constructor(private readonly client: ApiClient) {}

  async peek(code: string, telegramId: number): Promise<Peek | null> {
    return this.ask<Peek>("/links/peek", code, telegramId);
  }
  async consume(code: string, telegramId: number): Promise<Linked | null> {
    return this.ask<Linked>("/links/consume", code, telegramId);
  }
  private async ask<T>(path: string, code: string, telegramId: number): Promise<T | null> {
    const { status, data } = await this.client.request<T>("POST", path, undefined, { code, telegramUserId: telegramId });
    if (status === 200 && data) return data;
    if (status === 400 || status === 404 || status === 409) return null; // неверный, истёк или использован
    throw new DataUnavailableError(`API ответил ${status}`);
  }
  async revoke(subject: string): Promise<void> {
    await this.client.request("DELETE", "/links/current", subject);
  }
}

export type LinkResult =
  | { ok: true; previousOwner: number | null; target: string | null }
  | { ok: "confirm"; peek: Peek }
  | { ok: false; reason: "invalid"; attemptsLeft: number }
  | { ok: false; reason: "blocked"; minutes: number };

/** Привязка с ограничением попыток. Счётчик хранится в базе и переживает перезапуск. */
export class LinkService {
  constructor(
    private readonly storage: Storage, private readonly gateway: LinkGateway,
    private readonly now: () => number = Date.now,
  ) {}

  private failures(telegramId: number): { count: number; since: number } {
    const row = this.storage.db.prepare("SELECT count, since FROM code_failures WHERE telegram_id = ?")
      .get(telegramId) as { count: number; since: number } | undefined;
    return row && this.now() - row.since < FAILURE_WINDOW_MS ? row : { count: 0, since: this.now() };
  }

  /** confirmed=false: если источник умеет, сначала вернёт имя профиля для подтверждения. */
  async tryLink(telegramId: number, code: string, confirmed = true): Promise<LinkResult> {
    const before = this.failures(telegramId);
    if (before.count >= MAX_FAILURES) {
      return { ok: false, reason: "blocked", minutes: Math.max(1, Math.ceil((before.since + FAILURE_WINDOW_MS - this.now()) / 60_000)) };
    }
    const peek = !confirmed && this.gateway.peek ? await this.gateway.peek(code, telegramId) : undefined;
    if (peek) return { ok: "confirm", peek };
    const linked = peek === null ? null : await this.gateway.consume(code, telegramId);
    if (!linked) {
      const count = before.count + 1;
      // Блокировка отсчитывается от последней ошибки.
      this.storage.db.prepare(
        "INSERT INTO code_failures VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET count = excluded.count, since = excluded.since",
      ).run(telegramId, count, this.now());
      return count >= MAX_FAILURES
        ? { ok: false, reason: "blocked", minutes: FAILURE_WINDOW_MS / 60_000 }
        : { ok: false, reason: "invalid", attemptsLeft: MAX_FAILURES - count };
    }
    this.storage.db.prepare("DELETE FROM code_failures WHERE telegram_id = ?").run(telegramId);
    return { ok: true, previousOwner: this.storage.link(telegramId, linked.subject, this.now()), target: linked.target };
  }

  async unlink(telegramId: number): Promise<void> {
    const subject = this.storage.getSubject(telegramId);
    this.storage.unlink(telegramId);
    if (subject) await this.gateway.revoke(subject);
  }
}
