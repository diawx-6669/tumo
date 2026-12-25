import { Bot, GrammyError, type Context } from "grammy";
import type { BotInfo } from "./telegram-types.js";
import { dictionaries } from "../locales/index.js";
import { btn, lines, type Screen, type View } from "./screen.js";
import { route } from "./router.js";
import { targetToRoute, withSite } from "./site-links.js";
import { dayScreen } from "../handlers/day.js";
import { LocalPrefs, type NotifyPrefs } from "../services/prefs.js";
import { sendScreen, show } from "./render.js";
import { answerScreen, unknownScreen } from "../handlers/ask.js";
import { findRoomScreen, roomByIdScreen } from "../handlers/map.js";
import {
  languageScreen, notificationsScreen, previewMenuScreen, previewScreen, privacyScreen, settingsScreen, unlinkScreen,
} from "../handlers/settings.js";
import { RateLimiter } from "../middleware/rate-limit.js";
import { CATEGORIES, isCategory, previewMessage } from "../notifications/messages.js";
import { NotificationScheduler, rememberExistingAttempts } from "../notifications/scheduler.js";
import { AccessRevokedError, DataUnavailableError, type DataProvider } from "../providers/types.js";
import { ImageService } from "../services/images.js";
import { contextScreen } from "../handlers/context.js";
import { detectLanguage, findRoomId, recognize } from "../services/intents.js";
import { isLinkToken, normalizeCode, type LinkService } from "../services/linking.js";
import type { Lang, Storage } from "../services/storage.js";
import { esc } from "../utils/html.js";
import { log } from "../utils/log.js";

export interface BotDeps {
  token: string;
  provider: DataProvider;
  storage: Storage;
  links: LinkService;
  autoNotifications: boolean;
  /** local: данные не меняются, об этом честно пишем в настройках. */
  staticData: boolean;
  /** Без настроек уведомления хранятся локально. */
  prefs?: NotifyPrefs;
  /** Адрес сайта: пусто — работаем без него. */
  siteUrl?: string;
  images?: ImageService;
  limiter?: RateLimiter;
  botInfo?: BotInfo;
}

const COMMANDS = ["menu", "today", "next", "step", "map", "help", "language", "unlink"] as const;
const COMMAND_ROUTE: Partial<Record<(typeof COMMANDS)[number], string>> = {
  menu: "m", today: "s:today", next: "s:next", step: "n", map: "g:mine",
};

export interface QadamBot { bot: Bot; scheduler: NotificationScheduler; sendDay(telegramId: number, subject: string): Promise<void> }

export function createBot(d: BotDeps): QadamBot {
  const bot = new Bot(d.token, d.botInfo ? { botInfo: d.botInfo } : {});
  const images = d.images ?? new ImageService();
  const limiter = d.limiter ?? new RateLimiter();
  const { storage, provider } = d;
  const siteUrl = d.siteUrl ?? "";
  const prefs = d.prefs ?? new LocalPrefs(storage, CATEGORIES);
  /** Ссылки, которые ждут «Да, это мой профиль». Живут в памяти: после перезапуска ученик создаст новую. */
  const waiting = new Map<number, string>();

  const langOf = (ctx: Context): Lang => storage.getLang(ctx.from!.id) ?? (ctx.from!.language_code === "kk" ? "kk" : "ru");
  const dict = (ctx: Context) => dictionaries[langOf(ctx)];
  const view = (subject: string, lang: Lang, userId: number): View =>
    ({ p: provider, s: subject, t: dictionaries[lang], lang, images, checks: (id) => storage.getChecks(userId, id) });

  const connectScreen = (ctx: Context, prefix?: string): Screen => {
    const t = dict(ctx).start;
    return {
      text: prefix ? lines(prefix, "", t.connect) : t.connect,
      keyboard: [[btn(t.connectButton, "k", "primary")], [btn(t.howButton, "k:how")], [btn(dict(ctx).ask.parentButton, "k:parent"), btn(t.langButton, "k:lang")]],
    };
  };
  const codeScreen = (ctx: Context, how = false): Screen => {
    const t = dict(ctx).start;
    return { text: how ? (siteUrl ? dict(ctx).site.how : t.how) : t.enterCode, keyboard: [[how ? btn(t.connectButton, "k", "primary") : btn(t.howButton, "k:how")], [btn(dict(ctx).buttons.back, "k:home")]] };
  };

  // 1. Персональные функции — только в личном чате.
  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.from.is_bot) return;
    if (ctx.chat?.type === "private") return next();
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: dict(ctx).errors.privateOnly, show_alert: true }).catch(() => undefined);
    else if (ctx.message?.text?.startsWith("/")) await ctx.reply(dict(ctx).errors.privateOnly);
  });

  // 2. Ограничение частоты.
  bot.use(async (ctx, next) => {
    const verdict = limiter.check(ctx.from!.id);
    if (verdict === "ok") return next();
    if (verdict === "warn") {
      if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: dict(ctx).errors.tooFast }).catch(() => undefined);
      else await ctx.reply(dict(ctx).errors.tooFast);
    }
  });

  /** Привязка перечитывается из базы при каждом действии: отключение срабатывает сразу. */
  async function withLearner(ctx: Context, build: (v: View) => Promise<Screen | null>, retry = "m", lang = langOf(ctx)): Promise<void> {
    const home = async (v: View) => (await route(v, "m"))!;
    const subject = storage.getSubject(ctx.from!.id);
    if (!subject) return show(ctx, connectScreen(ctx));
    const v = view(subject, lang, ctx.from!.id);
    try {
      const screen = await build(v);
      await show(ctx, screen ? withSite(screen, retry, siteUrl, v.t) : await home(v));
    } catch (e) {
      if (e instanceof AccessRevokedError) {
        storage.unlink(ctx.from!.id);
        return show(ctx, connectScreen(ctx, dict(ctx).errors.revoked));
      }
      if (!(e instanceof DataUnavailableError)) throw e;
      const t = dict(ctx);
      await show(ctx, { text: t.errors.unavailable, keyboard: [[btn(t.errors.retry, retry, "primary")], [btn(t.buttons.menu, "m")]] });
    }
  }

  async function tryCode(ctx: Context, code: string, confirmed = false): Promise<void> {
    const t = dict(ctx);
    const userId = ctx.from!.id;
    // Код — секрет: убираем его из переписки, даже если он не подошёл.
    if (ctx.message) await ctx.api.deleteMessage(ctx.chat!.id, ctx.message.message_id).catch(() => undefined);
    let result;
    try { result = await d.links.tryLink(userId, code, confirmed); }
    catch (e) {
      if (!(e instanceof DataUnavailableError)) throw e;
      return show(ctx, { text: t.errors.unavailable, keyboard: [[btn(t.start.connectButton, "k")]] });
    }
    if (result.ok === "confirm") {
      waiting.set(userId, code);
      const s = dict(ctx).site;
      return show(ctx, {
        text: lines(s.confirm(`<b>${esc(result.peek.name)}</b>`), result.peek.replaces && `\n${s.replaces}`),
        keyboard: [[btn(s.yes, "lk:yes", "success")], [btn(s.no, "lk:no")]],
      });
    }
    if (!result.ok) {
      const text = result.reason === "blocked" ? t.start.blocked(result.minutes) : t.start.invalid(result.attemptsLeft);
      return show(ctx, { text, keyboard: [[btn(t.start.howButton, "k:how")]] });
    }
    storage.setLang(userId, langOf(ctx));
    if (result.previousOwner !== null) {
      const old = dictionaries[storage.getLang(result.previousOwner) ?? "ru"];
      await ctx.api.sendMessage(result.previousOwner, old.start.movedAway, { parse_mode: "HTML" }).catch(() => undefined);
    }
    const target = result.target;
    await withLearner(ctx, async (v) => {
      await rememberExistingAttempts(provider, storage, userId, v.s);
      const profile = await provider.getProfile(v.s);
      // Ученик пришёл с конкретной страницы сайта: сразу показываем её пару в боте.
      if (target && target !== "home") {
        const screen = await openTarget(v, target);
        if (screen) return { ...screen, text: `${t.start.linked(esc(profile.firstName)).split("\n")[0]}\n\n${screen.text}` };
      }
      return { text: t.start.linked(profile.firstName), keyboard: [[btn(t.start.openMenu, "m", "success")]] };
    });
  }

  /** Экран по ссылке с сайта. Задание открываем помощником, если его нужно исправить. */
  async function openTarget(v: View, target: string): Promise<Screen | null> {
    const data = targetToRoute(target);
    if (!data?.startsWith("task:")) return data ? route(v, data) : null;
    const activity = (await v.p.getActivities(v.s)).find((a) => a.id === data.slice(5));
    return activity ? route(v, `t:${activity.state === "rejected" || activity.state === "locked" ? "f" : "o"}:${activity.id}:s0`) : null;
  }

  const notifications = async (ctx: Context, v: View, patch?: Record<string, boolean>) => {
    const on = patch ? await prefs.set(ctx.from!.id, v.s, patch) : await prefs.get(ctx.from!.id, v.s);
    return notificationsScreen(v, (c) => on.has(c), d.autoNotifications, d.staticData);
  };

  bot.command("start", async (ctx) => {
    const code = normalizeCode(ctx.match);
    if (isLinkToken(ctx.match)) return tryCode(ctx, ctx.match);
    if (ctx.match.startsWith("go_")) {
      const target = ctx.match.slice(3);
      return withLearner(ctx, (v) => openTarget(v, target), targetToRoute(target)?.replace(/^task:(.*)$/, "t:o:$1") ?? "m");
    }
    if (code) return tryCode(ctx, code); // ссылка вида t.me/<бот>?start=ABCDEFGH
    if (storage.getSubject(ctx.from!.id)) return withLearner(ctx, (v) => route(v, "m"));
    const t = dict(ctx);
    const keyboard = [[btn("🇰🇿 Қазақша", "l:kk"), btn("🇷🇺 Русский", "l:ru")], [btn(t.ask.parentButton, "k:parent")]];
    const photo = await images.banner(t);
    await show(ctx, { text: t.start.welcome, keyboard, ...(photo ? { photo } : {}) });
  });
  bot.command("language", (ctx) => show(ctx, languageScreen(dict(ctx))));
  bot.command("help", (ctx) => show(ctx, { text: dict(ctx).help, keyboard: [[btn(dict(ctx).buttons.menu, "m")]] }));
  bot.command("unlink", (ctx) => withLearner(ctx, async (v) => unlinkScreen(v.t)));
  for (const [command, data] of Object.entries(COMMAND_ROUTE)) bot.command(command, (ctx) => withLearner(ctx, (v) => route(v, data), data));

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    const userId = ctx.from.id;
    let toast: string | undefined;
    try {
      if (data === "x") return;
      if (data === "l:ru" || data === "l:kk") {
        storage.setLang(userId, data.slice(2) as Lang);
        return await (storage.getSubject(userId) ? withLearner(ctx, (v) => route(v, "m")) : show(ctx, connectScreen(ctx)));
      }
      if (data === "lk:yes" || data === "lk:no") {
        const code = waiting.get(userId);
        waiting.delete(userId);
        if (code && data === "lk:yes") return await tryCode(ctx, code, true);
        if (storage.getSubject(userId)) return await withLearner(ctx, (v) => route(v, "m"));
        return await show(ctx, connectScreen(ctx, dict(ctx).site.cancelled));
      }
      if (data === "k") return await show(ctx, codeScreen(ctx));
      if (data === "k:how") return await show(ctx, codeScreen(ctx, true));
      if (data === "k:parent") return await show(ctx, { text: dict(ctx).ask.parentTitle, keyboard: [[btn(dict(ctx).buttons.back, "k:home")]] });
      if (data === "k:lang") return await show(ctx, languageScreen(dict(ctx), "k:home"));
      if (data === "k:home") return await (storage.getSubject(userId) ? withLearner(ctx, (v) => route(v, "m")) : show(ctx, connectScreen(ctx)));

      if (!storage.getSubject(userId)) toast = dict(ctx).errors.needLink;
      await withLearner(ctx, async (v) => {
        const [section, a, b] = data.split(":");
        if (section === "c") {
          if (!a) return settingsScreen(v);
          if (a === "lang") return languageScreen(v.t, "c");
          if (a === "priv") return privacyScreen(v.t);
          if (a === "un" && b === "yes") {
            await d.links.unlink(userId).catch((e: unknown) => {
              if (!(e instanceof AccessRevokedError)) log.warn("Сайт не подтвердил отключение, локальная привязка удалена");
            });
            return connectScreen(ctx, v.t.settings.unlinked);
          }
          if (a === "un") return unlinkScreen(v.t);
        }
        if (section === "o") {
          if (!a) return notifications(ctx, v);
          if (a === "t" && b && isCategory(b)) {
            return notifications(ctx, v, { [b]: !(await prefs.get(userId, v.s)).has(b) });
          }
          if (a === "all") {
            return notifications(ctx, v, Object.fromEntries(CATEGORIES.map((c) => [c, b === "1"])));
          }
          if (a === "p" && !b) return previewMenuScreen(v);
          if (a === "p" && b && isCategory(b)) return previewScreen(v, b);
          if (a === "s" && b && isCategory(b)) {
            const n = await previewMessage(v, b);
            if (n) {
              await sendScreen(ctx.api, ctx.chat!.id, withSite({ text: lines(n.text, "", v.t.notify.demoLabel), keyboard: [[n.button], [btn(v.t.buttons.menu, "m")]] }, "callback_data" in n.button ? n.button.callback_data : "", siteUrl, v.t));
              toast = v.t.notify.sent;
            }
            return previewScreen(v, b);
          }
        }
        if (section === "ck" && a && b && /^[0-9]$/.test(b)) {
          const activity = (await v.p.getActivities(v.s)).find((x) => x.id === a);
          if (activity?.state === "rejected") storage.toggleCheck(userId, a, Number(b));
          return route(v, `forecast:${a}`);
        }
        const screen = await route(v, data);
        if (!screen) toast = v.t.errors.stale;
        return screen;
      }, data);
    } finally {
      // Ответ нужен всегда, иначе на кнопке крутится индикатор. Для старых запросов Telegram вернёт ошибку — это нормально.
      await ctx.answerCallbackQuery(toast ? { text: toast } : {}).catch(() => undefined);
    }
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.slice(0, 300);
    const code = normalizeCode(text);
    const linked = storage.getSubject(ctx.from.id) !== null;
    // Подключённому ученику код нужен, только если он похож на код: есть дефис или цифра и одни заглавные.
    if (code && (!linked || /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(text.trim()))) return tryCode(ctx, code);
    const t = dict(ctx);
    if (!linked) {
      const looksLikeId = /^\s*TA-?\d{4}\s*$/i.test(text) || /^\s*[a-z]+\.[a-z]+\s*$/i.test(text);
      const s = codeScreen(ctx);
      return show(ctx, { ...s, text: looksLikeId ? t.start.byId : t.start.notCode });
    }
    const lang = detectLanguage(text, langOf(ctx));
    await withLearner(ctx, async (v) => {
      const room = findRoomId(text);
      const roomScreen = room && (await roomByIdScreen(v, room));
      if (roomScreen) return roomScreen;
      if (room) {
        const picker = await findRoomScreen(v);
        return { ...picker, text: lines(v.t.ask.missingRoom, picker.text) };
      }
      const intent = recognize(text);
      return (await contextScreen(v, text, intent ?? undefined)) ?? (intent ? answerScreen(v, intent, text) : unknownScreen(v));
    }, "q", lang);
  });
  bot.on("message", (ctx) => ctx.reply(dict(ctx).errors.textOnly));

  bot.catch(async ({ ctx, error }) => {
    log.error("Ошибка обработчика", error);
    if (error instanceof GrammyError && error.error_code === 403) return; // бот заблокирован пользователем
    if (ctx.chat?.type === "private" && ctx.from) {
      const t = dict(ctx);
      await ctx.reply(t.errors.unavailable, { parse_mode: "HTML", reply_markup: { inline_keyboard: [[btn(t.buttons.menu, "m")]] } }).catch(() => undefined);
    }
  });

  const scheduler = new NotificationScheduler({
    storage, prefs,
    viewFor: (id, subject, lang) => view(subject, lang, id),
    async send(telegramId, n, v) {
      const label = d.staticData ? v.t.notify.academicLabel(v.t.dateLong(await v.p.getAcademicToday(v.s))) : null;
      try {
        await sendScreen(bot.api, telegramId, withSite({ text: label ? lines(n.text, "", label) : n.text, keyboard: [[n.button], [btn(v.t.buttons.menu, "m")]] }, "callback_data" in n.button ? n.button.callback_data : "", siteUrl, v.t));
      } catch (e) {
        if (!(e instanceof GrammyError && e.error_code === 403)) throw e;
      }
    },
  });
  return {
    bot, scheduler,
    async sendDay(telegramId, subject) {
      const v = view(subject, storage.getLang(telegramId) ?? "ru", telegramId);
      await sendScreen(bot.api, telegramId, await dayScreen(v, siteUrl));
    },
  };
}

/** Команды и описание в карточке бота. Сбой здесь не мешает работе. */
export async function publishBotCard(bot: Bot): Promise<void> {
  for (const lang of ["ru", "kk"] as const) {
    const t = dictionaries[lang];
    const commands = COMMANDS.map((command) => ({ command, description: t.commands[command] }));
    for (const extra of lang === "ru" ? [{}, { language_code: "ru" as const }] : [{ language_code: "kk" as const }]) {
      await bot.api.setMyCommands(commands, { scope: { type: "all_private_chats" }, ...extra });
      await bot.api.setMyDescription(t.botDescription, extra);
      await bot.api.setMyShortDescription(t.botShortDescription, extra);
    }
  }
}
