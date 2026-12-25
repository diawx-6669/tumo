import { fold, monthIn } from "../services/understand.js";
import { addDays } from "../calculations/dates.js";
import { btn, footer, lines, type Screen, type View } from "../bot/screen.js";
import { sessionDetails } from "./schedule.js";
import { simulateAbsence } from "./attendance.js";
import type { Recognized } from "../services/intents.js";
import { findRoomId } from "../services/intents.js";
import { roomByIdScreen } from "./map.js";

const topics: [RegExp,string][] = [
  [/программир|programming|багдарламалау/, "Программирование"],
  [/генератив|generative|genai/, "Генеративный ИИ"],
  [/робот|robotic/, "Робототехника"], [/анимац|animation/, "Анимация"],
  [/3d|3д/, "3D-моделирование"], [/разработк\S* игр|game development|ойын/, "Разработка игр"],
  [/моушн|motion design/, "Моушн-дизайн"], [/графич|graphic design|графика/, "Графический дизайн"],
  [/музык|music/, "Цифровая музыка"], [/кинопроиз|filmmaking|кино/, "Кинопроизводство"],
  [/веб|web development/, "Веб-разработка"],
];
export function topicOf(q: string) { return topics.find(([pattern]) => pattern.test(fold(q)))?.[1]; }

export async function contextScreen(v: View, question: string, intent?: Recognized): Promise<Screen | undefined> {
  const q = fold(question);
  const { t, p, s } = v;
  const absence = /(?:пропущу|пропустим|не приду|пропустить|келмесем|жиберсем|калдырсам)/.test(q);
  const tomorrow = /(?:^| )(?:завтра|ертен)(?: |$)/.test(q);
  if (absence || (tomorrow && (!intent || ["next","today","where","week"].includes(intent.intent)))) {
    const date = addDays(await p.getAcademicToday(s), 1);
    const day = tomorrow ? await p.getSchedule(s, date, date) : [];
    if (tomorrow && (!day.length || !absence)) {
      const details = await Promise.all(day.map(x => sessionDetails(v,x)));
      return { text: lines(t.ask.tomorrow, ...details, !day.length && t.dateFull(date) + " · " + t.ask.emptyDay),
        keyboard: [[btn(t.schedule.next,"s:next"),btn(t.schedule.week,"s:w:0")],footer(t)] };
    }
    const n = Number(q.match(/(?:^| )(\d+)(?= |$)/)?.[1] ?? (/два|две|еки/.test(q) ? 2 : 1));
    if (n < 1 || n > 10) return {text:t.ask.range,keyboard:[footer(t,"a:all")]};
    return simulateAbsence(v,n);
  }
  if (intent?.intent === "parents" && /сводк|апта сайын|еженедел/.test(q))
    return {text:lines(t.ask.weeklyInfo,"",t.ask.parents),keyboard:[footer(t)]};
  if (intent?.intent === "where" && /число \d+/.test(q)) {
    const id = findRoomId(q.replace("число ", "кабинет "));
    if (id) return (await roomByIdScreen(v,id)) ?? undefined;
  }
  return undefined;
}

export function periodMonths(q: string, today: string): string[] {
  const words = fold(q).split(" ");
  const found = new Set(words.map(w => monthIn(w)).filter((x): x is string => !!x));
  const numeric = q.match(/\b(20\d{2})[-./](0?[1-9]|1[0-2])\b/)?.[2] ??
    q.match(/\b(0?[1-9]|1[0-2])[-./](20\d{2})\b/)?.[1];
  if (numeric) found.add(numeric.padStart(2,"0"));
  if (found.size) return [...found];
  const text = words.join(" ");
  if (/прошл\S* месяц|предыдущ\S* месяц|откен ай/.test(text)) return [addDays(today.slice(0,7)+"-01",-1).slice(0,7)];
  if (/этом месяце|этот месяц|текущ\S* месяц|осы ай/.test(text)) return [today.slice(0,7)];
  return [];
}
