import type { InlineKeyboardButton } from "grammy/types";
import type { Dict } from "../locales/index.js";
import type { Screen } from "./screen.js";

/** Разделы, которые можно открыть ссылкой t.me/<бот>?start=go_…  Данных ученика в ней нет: профиль берётся из привязки. */
const SECTIONS: Record<string, string> = { home: "m", schedule: "s", attendance: "a:all", risk: "a:freeze", workshops: "w:next", step: "n" };
/** Раздел из ссылки → данные кнопки. Чужое или испорченное значение даёт null. */
export function targetToRoute(target: string): string | null {
  if (Object.hasOwn(SECTIONS, target)) return SECTIONS[target]!;
  const room = /^map_([A-Za-z0-9]{1,8})$/.exec(target)?.[1];
  if (room) return `g:r:${room}`;
  const task = /^task_([A-Z0-9]{2,6}-\d{2})$/.exec(target)?.[1];
  return task ? `task:${task}` : null;
}

/** Та же страница на сайте. null — у экрана нет пары. */
export function routeToSite(data: string): string | null {
  const [section, a, b] = data.split(":");
  if (section === "s") return "#/schedule";
  if (section === "a") return a === "freeze" ? "#/attendance/risk" : "#/attendance";
  if ((section === "t" && a && "ofq".includes(a) && b) || (section === "ck" && a)) return `#/path/${encodeURIComponent(section === "ck" ? a : b!)}`;
  if (section === "forecast" && a) return `#/path/${encodeURIComponent(a)}`;
  if (["t", "w", "n", "forecast"].includes(section!)) return "#/path";
  if (section === "g") return a === "r" && b ? `#/map/${encodeURIComponent(b)}` : "#/map";
  return null;
}

/** Добавляет «Открыть на сайте» перед последним рядом. Вход на сайте проверяется отдельно, в ссылке секретов нет. */
export function withSite(screen: Screen, data: string, siteUrl: string, t: Dict): Screen {
  const path = siteUrl && routeToSite(data);
  if (!path) return screen;
  const row: InlineKeyboardButton[] = [{ text: t.site.open, url: `${siteUrl}/${path}` }];
  return { ...screen, keyboard: [...screen.keyboard.slice(0, -1), row, ...screen.keyboard.slice(-1)] };
}
