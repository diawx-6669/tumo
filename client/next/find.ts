/* Поиск по кабинету: русский, казахский, латиница и опечатки. Всё считается в браузере */
import type { Center, Dashboard, Language, NavTarget } from '@shared/contracts';
import { fmtDate, makeT, placeLabel, roomLabel, activityLabel } from '../i18n';
import type { Screen } from '../nav';
import type { IconName } from '../ui';
import type { Tool } from './open';

export type Group = 'section' | 'tool' | 'activity' | 'workshop' | 'room' | 'friend';
export type Entry = { key: string; group: Group; icon: IconName; title: string; note: string; words: string[]; extra: string[]; to: { go: NavTarget | Screen } | { tool: Tool } };

const KK: Record<string, string> = { ә: 'а', ғ: 'г', қ: 'к', ң: 'н', ө: 'о', ұ: 'у', ү: 'у', һ: 'х', і: 'и', ё: 'е', й: 'и' };
const LAT: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export const toWords = (s: string) => s.toLowerCase().normalize('NFC').replace(/[әғқңөұүһіёй]/g, (c) => KK[c]!).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const latin = (s: string) => s.replace(/[а-я]/g, (c) => LAT[c] ?? c);

/** Сколько правок отделяет слова: вставка, пропуск, замена, перестановка соседних букв */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[a.length]![b.length]!;
}
const wordScore = (q: string, w: string): number => {
  if (w === q) return 0;
  if (w.startsWith(q)) return 1;
  if (q.length >= 3 && w.includes(q)) return 2;
  if (q.length < 4 || /\d/.test(q)) return Infinity;
  const allow = q.length >= 7 ? 2 : 1;
  const best = Math.min(...[-1, 0, 1].map((k) => distance(q, w.slice(0, q.length + k))));
  return best <= allow ? 2 + best * 2 : Infinity;
};
const against = (q: string, list: string[]) => { const l = latin(q); return Math.min(Infinity, ...list.map((w) => Math.min(wordScore(q, w), l === q ? Infinity : wordScore(l, w) + 0.5))); };

export function search(entries: Entry[], query: string, limit = 24): Entry[] {
  const q = toWords(query);
  if (!q.length) return entries.filter((e) => e.group === 'section' || e.group === 'tool');
  return entries.map((e, i) => ({ e, i, s: q.reduce((sum, w) => sum + Math.min(against(w, e.words), against(w, e.extra) + 1.5), 0) }))
    .filter((x) => x.s < Infinity).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit).map((x) => x.e);
}

type Row = [to: Screen, icon: IconName, ru: string, kk: string, also: string];
const SECTIONS: Row[] = [
  ['today', 'today', 'Сегодня', 'Бүгін', 'главная басты что делать'],
  ['path', 'path', 'Путь', 'Жолым', 'активности задания воркшопы тапсырма прогресс'],
  ['schedule', 'calendar', 'Расписание', 'Кесте', 'календарь когда пара занятия сабақ уақыт'],
  ['map', 'map', 'Карта центра', 'Орталық картасы', 'кабинет этаж где как пройти қайда'],
  ['attendance', 'chart', 'Посещаемость', 'Қатысу', 'журнал пропуски freeze процент қалдырған'],
  ['family', 'family', 'Семья', 'Отбасы', 'родители мама папа ссылка qr ата-ана сілтеме моя история паспорт'],
  ['friends', 'users', 'Друзья', 'Достар', 'заявки өтінім'],
  ['assistant', 'chat', 'Быстрые ответы', 'Жылдам жауаптар', 'помощник вопрос сұрақ көмекші'],
  ['profile', 'user', 'Профиль и защита', 'Профиль және қорғау', 'пароль выйти цвет құпиясөз түс коуч'],
];
type ToolRow = [tool: Tool, icon: IconName, ru: string, kk: string, also: string, when: (d: Dashboard) => boolean];
export const TOOLS: ToolRow[] = [
  ['go', 'map', 'Иду в TUMO', 'TUMO-ға барамын', 'дорога как пройти время кабинет жол', (d) => !!d.nextSession],
  ['check', 'check', 'Проверь себя перед сдачей', 'Тапсырар алдында өзіңді тексер', 'замечания исправить ескерту түзету', (d) => d.activities.some((a) => a.state === 'rework' || a.state === 'blocked')],
  ['coach', 'chat', 'Вопросы коучу', 'Коучқа сұрақтар', 'встреча записать кездесу', () => true],
  ['timer', 'clock', 'Таймер самообучения', 'Өздік оқу таймері', 'помидор 25 минут перерыв үзіліс', () => true],
  ['book', 'redo', 'Книга замечаний', 'Ескертулер кітабы', 'reject отзывы преподаватель', (d) => d.activities.some((a) => a.rejects > 0)],
  ['compare', 'chart', 'Сравнить воркшопы', 'Воркшоптарды салыстыру', 'выбрать варианты таңдау', (d) => d.options.length > 1],
  ['tour', 'eye', 'Экскурсия за 90 секунд', '90 секундтық экскурсия', 'показать обучение таныстыру', () => true],
];

export function buildIndex(d: Dashboard, center: Center | null, lang: Language): Entry[] {
  const t = makeT(lang);
  const make = (e: Omit<Entry, 'words' | 'extra'> & { extra: string }): Entry => ({ ...e, words: toWords(e.title), extra: toWords(e.extra) });
  const shops = new Map([...d.history, ...d.options, ...(d.next ? [d.next] : []), ...(d.current ? [d.current] : [])].map((w) => [w.id, w]));
  return [
    ...SECTIONS.map(([s, icon, ru, kk, also]) => make({ key: `s-${s}`, group: 'section', icon, title: t(ru, kk), note: t('Раздел', 'Бөлім'), extra: `${ru} ${kk} ${also}`, to: { go: s } })),
    ...TOOLS.filter((x) => x[5](d)).map(([tool, icon, ru, kk, also]) => make({ key: `t-${tool}`, group: 'tool' as const, icon, title: t(ru, kk), note: t('Инструмент', 'Құрал'), extra: `${ru} ${kk} ${also}`, to: { tool } })),
    ...d.activities.map((a) => make({ key: `a-${a.id}`, group: 'activity', icon: 'path', title: a.title, note: `${a.skill[lang]}, ${activityLabel(a.state, lang)}`, extra: `${a.skill.ru} ${a.skill.kk} ${a.skill.en}`, to: { go: { screen: 'path', activityId: a.id } } })),
    ...[...shops.values()].map((w) => make({ key: `w-${w.id}`, group: 'workshop', icon: 'calendar', title: w.title, note: `${t('Воркшоп', 'Воркшоп')}, ${fmtDate(w.startDate, lang)}, ${placeLabel(w.room, w.floor, lang)}`, extra: `воркшоп ${w.skill.ru} ${w.skill.kk} ${w.leader}`, to: { go: 'path' } })),
    ...(center?.rooms ?? []).map((r) => make({ key: `r-${r.id}`, group: 'room', icon: 'map', title: roomLabel(r.id, lang), note: r.howToGet, extra: `кабинет комната бөлме ${r.id} ${r.kind === 'self-learning' ? 'самообучение зона өздік оқу' : ''} ${r.kind === 'cafe' ? 'еда столовая тамақ' : ''}`, to: { go: { screen: 'map', roomId: r.id } } })),
    ...d.friends.map((f) => make({ key: `f-${f.ref}`, group: 'friend', icon: 'users', title: `${f.firstName} ${f.lastName}`, note: t('Друг', 'Дос'), extra: '', to: { go: 'friends' } })),
  ];
}
