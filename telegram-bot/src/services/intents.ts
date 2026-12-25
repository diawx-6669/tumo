/**
 * Понимание вопроса без сети и языковой модели. Основные правила — те же, что на сайте (understand.ts).
 * Здесь только темы, которых на сайте нет, и перевод тем в экраны бота.
 */
import { fold, intentOf, languageOf, monthIn, type SiteIntent } from "./understand.js";

export type Intent =
  | "currentWorkshop" | "friends" | "friendsNow" | "why" | "forecast" | "hello" | "thanks" | "help" | "coach" | "freeze" | "fix" | "todo"
  | "nextWorkshop" | "completed" | "participated" | "where" | "selfLearning" | "week" | "today" | "next" | "absences" | "attendance" | "step"
  | "parents" | "protect" | "path" | "chat";

/** year — год, если ученик назвал его явно. */
export interface Recognized { intent: Intent; month: string | null; year: string | null }

const SITE: Record<SiteIntent, Intent> = {
  now: "where", room: "where", "self-learning": "selfLearning", "next-workshop": "nextWorkshop", requirements: "todo", absences: "absences",
  percent: "attendance", freeze: "freeze", coach: "coach", blocked: "fix", participated: "participated", completed: "completed", schedule: "week",
  friends: "friends", "friends-now": "friendsNow", parents: "parents", protect: "protect", path: "path", chat: "chat", step: "step",
};

const has = (text: string, pattern: RegExp) => pattern.test(` ${fold(text)} `);
const WHEN = / (когда|кагда|во сколько|скоро|кашан|сагат нешеде) /;
const LESSON = / (занят\S*|урок\S*|пар[аыу]|сабак\S*|сабаг\S*) /;

/** Темы, которые есть только в боте. Проверяются раньше общих правил. */
function own(text: string): Intent | null {
  if (has(text, / (зачтут|засчитают|кабылданса) /)) return "forecast";
  if (has(text, / (почему|неге) (именно|дал|осы|это$)/)) return "why";
  if (has(text, / (воркшоп|воркшоб|workshop)/) && has(text, / (текущ\S*|казирги|сейчас|казир) /)) return "currentWorkshop";
  if (has(text, / (исправ\S*|переделать|тузет\S*|ескертпе\S*|замечан\S*) /)) return "fix";
  if (has(text, / (апта|недел)/) && has(text, / (следующ|прошл|предыдущ|келеси|откен)/)) return "week";
  if (has(text, LESSON) && has(text, WHEN)) return "next";
  if (has(text, / (следующ\S*|следущ\S*|ближайш\S*|келеси|завтра|ертен) /) && has(text, LESSON)) return "next";
  if (has(text, / (следующ\S*|келеси) (шаг|кадам)/)) return "step";
  if (has(text, / (сегодня|бугин) /) && !has(text, / (куда|где|кайда|кай) /)) return "today";
  return null;
}
/** Вежливости и помощь — только если больше ничего не подошло. */
function small(text: string): Intent | null {
  if (has(text, / (спасибо|рахмет) /)) return "thanks";
  if (has(text, / (привет|салем|здравствуй\S*|салам|hello|hi) /)) return "hello";
  if (has(text, / (помощь|help|что ты умеешь|комек) /)) return "help";
  return null;
}

export function recognize(text: string): Recognized | null {
  const site = intentOf(text);
  // Разговор о друзьях, родителях, пароле и чате общие правила понимают точнее.
  const strict = site && ["chat", "friends-now", "friends", "protect", "path", "parents", "participated", "freeze", "absences"].includes(site);
  const intent = (strict ? null : own(text)) ?? (site ? SITE[site] : null) ?? small(text);
  if (!intent) return null;
  return { intent, month: monthIn(text), year: /(?<!\d)(20\d{2})(?!\d)/.exec(text.replace(/\bTA-?\d{4}\b/gi, ""))?.[1] ?? null };
}

const tokenize = (text: string): string[] => fold(text).split(" ").filter(Boolean);
const ROOM_BEFORE = /(?:кабинет\p{L}*|комнат\p{L}*|room|бөлме\p{L}*)\s*№?\s*(\d{1,6})(?!\d)/iu;
const ROOM_AFTER = /(?<!\d)(\d{1,6})\s*-?\s*(?:кабинет|комнат|бөлме)/iu;

/** «кабинет 12», «12-кабинет», «где Robotics», «кафе». */
export function findRoomId(text: string): string | null {
  const number = (ROOM_BEFORE.exec(text) ?? ROOM_AFTER.exec(text))?.[1];
  if (number) return String(Number(number));
  const words = tokenize(text);
  const only = words.length <= 3;
  if (only && /^\d{1,2}$/.test(text.trim())) return String(Number(text.trim()));
  if (only && words.includes("robotics")) return "Robotics";
  if (only && words.includes("sl2")) return "SL2";
  if (only && words.includes("sl")) return "SL";
  if (only && words.some((w) => w.startsWith("кафе"))) return "Кафе";
  return null;
}

/** Язык вопроса важнее языка интерфейса. */
export const detectLanguage = languageOf;
