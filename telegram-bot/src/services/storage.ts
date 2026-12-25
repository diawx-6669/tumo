import "../utils/warnings.js";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { STATE_DIR } from "../utils/paths.js";

const { DatabaseSync } = await import("node:sqlite");

export type Lang = "ru" | "kk";
export const DEFAULT_DB = join(STATE_DIR, "qadam.sqlite");

/**
 * Локальное состояние бота. Из Telegram храним только числовой ID:
 * без имени, username, телефона и текста сообщений.
 */
export class Storage {
  readonly db: InstanceType<typeof DatabaseSync>;

  constructor(file: string = DEFAULT_DB) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    // CLI и бот открывают файл одновременно: WAL и ожидание вместо ошибки «database is locked».
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS users (telegram_id INTEGER PRIMARY KEY, lang TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS links (telegram_id INTEGER PRIMARY KEY, subject TEXT NOT NULL UNIQUE, linked_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS codes (code_hash TEXT PRIMARY KEY, subject TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER);
      CREATE TABLE IF NOT EXISTS code_failures (telegram_id INTEGER PRIMARY KEY, count INTEGER NOT NULL, since INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS notify_prefs (telegram_id INTEGER NOT NULL, category TEXT NOT NULL, enabled INTEGER NOT NULL, PRIMARY KEY (telegram_id, category));
      CREATE TABLE IF NOT EXISTS checks (telegram_id INTEGER NOT NULL, activity_id TEXT NOT NULL, item INTEGER NOT NULL, PRIMARY KEY (telegram_id, activity_id, item));
      CREATE TABLE IF NOT EXISTS notify_sent (telegram_id INTEGER NOT NULL, event_key TEXT NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (telegram_id, event_key));
    `);
  }

  close(): void { this.db.close(); }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  getMeta(key: string): string | null {
    return (this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
  }
  setMeta(key: string, value: string): void {
    this.db.prepare("INSERT INTO meta VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }

  getLang(telegramId: number): Lang | null {
    return (this.db.prepare("SELECT lang FROM users WHERE telegram_id = ?").get(telegramId) as { lang: Lang } | undefined)?.lang ?? null;
  }
  setLang(telegramId: number, lang: Lang): void {
    this.db.prepare("INSERT INTO users VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET lang = excluded.lang").run(telegramId, lang);
  }

  getSubject(telegramId: number): string | null {
    return (this.db.prepare("SELECT subject FROM links WHERE telegram_id = ?").get(telegramId) as { subject: string } | undefined)?.subject ?? null;
  }
  listLinks(): { telegramId: number; subject: string }[] {
    return this.db.prepare("SELECT telegram_id AS telegramId, subject FROM links").all() as { telegramId: number; subject: string }[];
  }

  /** Один ученик — один Telegram. Возвращает прежнего владельца, если привязка перешла. */
  link(telegramId: number, subject: string, now: number): number | null {
    return this.transaction(() => {
      const previous = this.db.prepare("SELECT telegram_id AS id FROM links WHERE subject = ? AND telegram_id <> ?")
        .get(subject, telegramId) as { id: number } | undefined;
      if (previous) this.eraseLink(previous.id);
      this.eraseLink(telegramId);
      this.db.prepare("INSERT INTO links VALUES (?, ?, ?)").run(telegramId, subject, now);
      return previous?.id ?? null;
    });
  }
  /** Удаляет привязку и всё, что с ней связано. Остаётся только выбранный язык. */
  unlink(telegramId: number): boolean {
    return this.transaction(() => this.eraseLink(telegramId));
  }
  private eraseLink(telegramId: number): boolean {
    this.db.prepare("DELETE FROM checks WHERE telegram_id = ?").run(telegramId);
    this.db.prepare("DELETE FROM notify_prefs WHERE telegram_id = ?").run(telegramId);
    this.db.prepare("DELETE FROM notify_sent WHERE telegram_id = ?").run(telegramId);
    return this.db.prepare("DELETE FROM links WHERE telegram_id = ?").run(telegramId).changes > 0;
  }

  /** Личный чек-лист самопроверки. На оценки и данные TUMO не влияет. */
  getChecks(telegramId: number, activityId: string): Set<number> {
    const rows = this.db.prepare("SELECT item FROM checks WHERE telegram_id = ? AND activity_id = ?").all(telegramId, activityId) as { item: number }[];
    return new Set(rows.map((r) => r.item));
  }
  toggleCheck(telegramId: number, activityId: string, item: number): void {
    const off = this.db.prepare("DELETE FROM checks WHERE telegram_id = ? AND activity_id = ? AND item = ?").run(telegramId, activityId, item).changes > 0;
    if (!off) this.db.prepare("INSERT INTO checks VALUES (?, ?, ?)").run(telegramId, activityId, item);
  }

  getNotifyPref(telegramId: number, category: string): boolean | null {
    const row = this.db.prepare("SELECT enabled FROM notify_prefs WHERE telegram_id = ? AND category = ?")
      .get(telegramId, category) as { enabled: number } | undefined;
    return row ? row.enabled === 1 : null;
  }
  setNotifyPref(telegramId: number, category: string, enabled: boolean): void {
    this.db.prepare("INSERT INTO notify_prefs VALUES (?, ?, ?) ON CONFLICT(telegram_id, category) DO UPDATE SET enabled = excluded.enabled")
      .run(telegramId, category, enabled ? 1 : 0);
  }

  /** true — событие зарегистрировано впервые и его можно отправить. */
  claimEvent(telegramId: number, eventKey: string, now: number): boolean {
    return this.db.prepare("INSERT OR IGNORE INTO notify_sent VALUES (?, ?, ?)").run(telegramId, eventKey, now).changes > 0;
  }
  releaseEvent(telegramId: number, eventKey: string): void {
    this.db.prepare("DELETE FROM notify_sent WHERE telegram_id = ? AND event_key = ?").run(telegramId, eventKey);
  }
}
