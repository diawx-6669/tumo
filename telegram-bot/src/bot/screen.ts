import type { InlineKeyboardButton } from "grammy/types";
import type { Dict } from "../locales/index.js";
import type { DataProvider } from "../providers/types.js";
import type { ImageService } from "../services/images.js";
import type { Lang } from "../services/storage.js";

/** Готовый экран. Обработчики строят экраны, а отправкой занимается render.ts. */
export interface Screen {
  text: string;
  keyboard: InlineKeyboardButton[][];
  photo?: Buffer;
}

/** Всё, что нужно экрану. subject приходит из проверенной привязки, а не из нажатой кнопки. */
export interface View {
  p: DataProvider;
  s: string;
  t: Dict;
  lang: Lang;
  images: ImageService;
  /** Отмеченные пункты личного чек-листа. */
  checks?: (activityId: string) => Set<number>;
}

export type Button = InlineKeyboardButton;
type Style = "primary" | "success" | "danger";
export const btn = (text: string, data: string, style?: Style): Button =>
  ({ text, callback_data: data, ...(style ? { style } : {}) });

export const lines = (...parts: (string | null | false | undefined)[]): string =>
  parts.filter((x): x is string => typeof x === "string").join("\n");

export const quote = (...parts: (string | null | false | undefined)[]): string =>
  `<blockquote>${lines(...parts)}</blockquote>`;

/** Последний ряд экрана: назад и главное меню. */
export const footer = (t: Dict, back?: string): Button[] =>
  back ? [btn(t.buttons.back, back), btn(t.buttons.menu, "m")] : [btn(t.buttons.menu, "m")];

export const pairs = (buttons: Button[], perRow = 2): Button[][] => {
  const rows: Button[][] = [];
  for (let i = 0; i < buttons.length; i += perRow) rows.push(buttons.slice(i, i + perRow));
  return rows;
};

export const SKILL_ICON: Record<string, string> = {
  "Генеративный ИИ": "✨", "Программирование": "💻", "Разработка игр": "🎮", "Робототехника": "🤖",
  "Кинопроизводство": "🎬", "Графический дизайн": "🎨", "Анимация": "🎞", "3D-моделирование": "🧊",
  "Цифровая музыка": "🎧", "Веб-разработка": "🌐", "Моушн-дизайн": "💫",
};
export const icon = (skill: string): string => SKILL_ICON[skill] ?? "📘";
