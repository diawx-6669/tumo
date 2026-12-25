import { GrammyError, InputFile, type Api, type Context } from "grammy";
import type { InlineKeyboardMarkup } from "grammy/types";
import type { Screen } from "./screen.js";

const markup = (s: Screen): InlineKeyboardMarkup => ({ inline_keyboard: s.keyboard });
const png = (data: Buffer) => new InputFile(data, "qadam.png");
const isError = (e: unknown, text: string) => e instanceof GrammyError && e.description.includes(text);

/**
 * Telegram принимает в кнопках не любой адрес (например, учебный http://localhost).
 * Тогда показываем экран без кнопок-ссылок, а не ошибку.
 */
const badUrl = (e: unknown) => e instanceof GrammyError && /BUTTON_URL_INVALID|URL.*invalid|wrong HTTP URL|unsupported URL/i.test(e.description);
const withoutUrls = (s: Screen): Screen => ({ ...s, keyboard: s.keyboard.map((r) => r.filter((b) => !("url" in b))).filter((r) => r.length > 0) });

export async function sendScreen(api: Api, chatId: number, screen: Screen): Promise<void> {
  try { await send(api, chatId, screen); } catch (e) { if (!badUrl(e)) throw e; await send(api, chatId, withoutUrls(screen)); }
}

async function send(api: Api, chatId: number, screen: Screen): Promise<void> {
  if (screen.photo) {
    await api.sendPhoto(chatId, png(screen.photo), { caption: screen.text, parse_mode: "HTML", reply_markup: markup(screen) });
  } else {
    await api.sendMessage(chatId, screen.text, { parse_mode: "HTML", reply_markup: markup(screen), link_preview_options: { is_disabled: true } });
  }
}

/**
 * Показывает экран. После нажатия кнопки меняет текущее сообщение.
 * Telegram не превращает текст в фото: в этом случае шлём новое сообщение и убираем старое.
 */
export async function show(ctx: Context, full: Screen, screen: Screen = full): Promise<void> {
  const chatId = ctx.chat!.id;
  const message = ctx.callbackQuery?.message;
  if (!message) return sendScreen(ctx.api, chatId, screen);
  const hasPhoto = "photo" in message && message.photo !== undefined;
  const hasText = "text" in message && message.text !== undefined;
  try {
    if (screen.photo && hasPhoto) {
      await ctx.api.editMessageMedia(chatId, message.message_id,
        { type: "photo", media: png(screen.photo), caption: screen.text, parse_mode: "HTML" }, { reply_markup: markup(screen) });
      return;
    }
    if (!screen.photo && hasText) {
      await ctx.api.editMessageText(chatId, message.message_id, screen.text,
        { parse_mode: "HTML", reply_markup: markup(screen), link_preview_options: { is_disabled: true } });
      return;
    }
  } catch (e) {
    if (badUrl(e) && screen === full) return show(ctx, full, withoutUrls(full));
    if (isError(e, "message is not modified")) return; // повторное нажатие той же кнопки
    if (!(e instanceof GrammyError) || e.error_code !== 400) throw e;
    // Сообщение удалено или слишком старое — ниже отправим новое.
  }
  await sendScreen(ctx.api, chatId, screen);
  await ctx.api.deleteMessage(chatId, message.message_id).catch(() => undefined);
}
