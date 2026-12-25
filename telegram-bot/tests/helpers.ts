import type { Update } from "grammy/types";
import { createBot, type BotDeps } from "../src/bot/create.js";
import { RateLimiter } from "../src/middleware/rate-limit.js";
import { LocalDataProvider } from "../src/providers/local.js";
import type { DataProvider } from "../src/providers/types.js";
import { ImageService } from "../src/services/images.js";
import { LinkService, LocalLinkGateway, type LinkGateway } from "../src/services/linking.js";
import { Storage } from "../src/services/storage.js";
import { DATA_DIR } from "../src/utils/paths.js";

export const provider = new LocalDataProvider(DATA_DIR, "2026-12-22");
export const images = new ImageService();
export interface Button { text: string; callback_data?: string; copy_text?: { text: string }; url?: string }
export interface Call { method: string; payload: Record<string, unknown> }
export interface Shown { text: string; buttons: Button[]; photo: boolean }

/** Имитация Telegram: записывает вызовы Bot API и позволяет «нажимать» кнопки. Токен и сеть не нужны. */
export function harness(o: Partial<BotDeps> & { gateway?: LinkGateway; now?: () => number; provider?: DataProvider } = {}) {
  const storage = o.storage ?? new Storage(":memory:");
  const now = o.now ?? Date.now;
  const gateway = o.gateway ?? new LocalLinkGateway(storage, now);
  const calls: Call[] = [];
  const fail = new Map<string, { error_code: number; description: string }>();
  const { bot, scheduler, sendDay } = createBot({
    token: "1:test", provider: o.provider ?? provider, storage, links: new LinkService(storage, gateway, now),
    autoNotifications: true, staticData: true, images,
    ...(o.prefs ? { prefs: o.prefs } : {}), ...(o.siteUrl ? { siteUrl: o.siteUrl } : {}), limiter: o.limiter ?? new RateLimiter(1e9),
    botInfo: { id: 1, is_bot: true, first_name: "Qadam", username: "qadam_test_bot" } as never,
  });
  let id = 100;
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const error = fail.get(method);
    if (error) return { ok: false, ...error } as never;
    return { ok: true, result: method.startsWith("send") ? { message_id: ++id } : true } as never;
  });

  const user = (uid: number, lang = "ru") => ({ id: uid, is_bot: false, first_name: "U", language_code: lang });
  let update = 1;
  const run = async (u: Record<string, unknown>) => { calls.length = 0; await bot.handleUpdate({ update_id: update++, ...u } as Update).catch((e: { error?: unknown }) => { throw e.error ?? e; }); };
  const text = (uid: number, value: string, chat = "private") => run({ message: {
    message_id: ++id, date: 1, chat: { id: chat === "private" ? uid : -5, type: chat }, from: user(uid), text: value,
    ...(value.startsWith("/") ? { entities: [{ type: "bot_command", offset: 0, length: value.split(" ")[0]!.length }] } : {}) } });
  const press = (uid: number, data: string, photo = false, chat = "private") => run({ callback_query: {
    id: String(update), from: user(uid), chat_instance: "1", data,
    message: { message_id: 50, date: 1, chat: { id: chat === "private" ? uid : -5, type: chat }, ...(photo ? { photo: [{}] } : { text: "old" }) } } });
  /** Последний показанный экран. */
  const screen = (): Shown => {
    const c = calls.findLast((x) => ["sendMessage", "sendPhoto", "editMessageText", "editMessageMedia"].includes(x.method));
    if (!c) throw new Error("Экран не показан: " + calls.map((x) => x.method).join());
    const p = c.payload as { text?: string; caption?: string; media?: { caption?: string }; reply_markup?: { inline_keyboard: Button[][] } };
    return { text: p.text ?? p.caption ?? p.media?.caption ?? "", photo: c.method === "sendPhoto" || c.method === "editMessageMedia", buttons: p.reply_markup?.inline_keyboard.flat() ?? [] };
  };
  const toast = () => (calls.find((c) => c.method === "answerCallbackQuery")?.payload.text as string | undefined);
  const link = (uid: number, learner: string) => storage.link(uid, learner, 1);
  return { bot, scheduler, sendDay, storage, gateway, calls, fail, text, press, screen, toast, link };
}
