/* Сценарий фильма: какие сцены есть у этого ученика и что в них сказано. Без React, поэтому проверяется тестами.
   Сцена с нулём не появляется: вместо неё остаётся то, что уже сделано */
import type { Language, SkillId } from '@shared/contracts';
import { fmtDate, fmtDay, fmtRange, makeT, plural } from '../../i18n';
import { colorOf, LOOKS } from './look';
import { readiness, type Story } from './model';

export type Scene = { ms: number; title: string; note: string } & (
  | { id: 'hello'; name: string }
  | { id: 'skills'; bands: { label: string; skill: SkillId }[] }
  | { id: 'workshops'; count: number; names: string[] }
  | { id: 'awards'; count: number; items: { title: string; color: string }[] }
  | { id: 'week'; count: number; days: number[] | null; items: string[] }
  | { id: 'now'; place: string }
  | { id: 'goal'; done: number; total: number; left: string[] }
  | { id: 'finale' }
);
export const MOTTO = 'Әр қадам — жаңа мүмкіндік.';

export function scenesOf(s: Story, lang: Language): Scene[] {
  const t = makeT(lang), me = s.voice === 'me', beginner = s.onboarding !== null;
  const scenes: Scene[] = [];
  scenes.push({
    id: 'hello', ms: 5200, name: s.firstName,
    title: beginner ? t('Начало пути', 'Жолдың басы') : me ? t('Твоя история в TUMO', 'TUMO-дағы оқиғаң') : t('История обучения в TUMO', 'TUMO-дағы оқу жолы'),
    note: s.since ? t(`Первый шаг: ${fmtDate(s.since, lang)} ${s.since.slice(0, 4)}`, `Алғашқы қадам: ${s.since.slice(0, 4)} жылғы ${fmtDate(s.since, lang)}`) : t(`Данные на ${fmtDate(s.asOf, lang)}`, `${fmtDate(s.asOf, lang)} күнгі деректер`),
  });
  const skills = s.skills.length ? s.skills : s.onboarding?.triedSkills ?? [];
  if (skills.length) scenes.push({
    id: 'skills', ms: 5200, bands: skills.map((k) => ({ label: k[lang], skill: k.id })),
    title: beginner ? t('Уже испытано на деле', 'Іс жүзінде байқап көрілді') : me ? t('Твои направления', 'Сенің бағыттарың') : t('Выбранные направления', 'Таңдалған бағыттар'),
    note: beginner ? t(`${s.onboarding!.tried} из ${s.onboarding!.total} направлений`, `${s.onboarding!.total} бағыттың ${s.onboarding!.tried}-і`) : '',
  });
  const complete = s.workshops.filter((w) => w.state === 'complete');
  if (s.completedCount > 0) scenes.push({
    id: 'workshops', ms: 5000, count: s.completedCount, names: complete.map((w) => w.title),
    title: t(plural(s.completedCount, 'воркшоп пройден', 'воркшопа пройдено', 'воркшопов пройдено'), 'воркшоп аяқталды'), note: t('От первого урока до результата', 'Алғашқы сабақтан нәтижеге дейін'),
  });
  if (s.awards.length) scenes.push({
    id: 'awards', ms: 6000, count: s.awards.length, items: s.awards.map((a) => ({ title: a.title, color: colorOf(a.skill) })),
    title: t(plural(s.awards.length, 'задание принято', 'задания принято', 'заданий принято'), 'тапсырма қабылданды'),
    note: s.awardsSince ? t(`С ${fmtDate(s.awardsSince, lang)}`, `${fmtDate(s.awardsSince, lang)} бері`) : t('Каждая звезда — принятая работа', 'Әр жұлдыз — қабылданған жұмыс'),
  });
  const b = s.bestWeek;
  if (b) scenes.push({
    id: 'week', ms: 5400, count: b.titles.length, days: b.days, items: b.titles,
    title: b.tie ? t('Одна из самых сильных недель', 'Ең нәтижелі апталардың бірі') : t('Самая сильная неделя', 'Ең нәтижелі апта'),
    note: `${fmtRange(b.from, b.to, lang)} ${b.from.slice(0, 4)}`,
  });
  const cur = s.workshops.find((w) => w.state === 'current'), next = s.workshops.find((w) => w.state === 'next');
  scenes.push({
    id: 'now', ms: 5000, place: cur ? cur.title : beginner ? t('Онбординг', 'Онбординг') : t('Самообучение', 'Өздік оқу'), title: t('Сейчас', 'Қазір'),
    note: cur?.endDate ? t(`Воркшоп идёт до ${fmtDate(cur.endDate, lang)}`, `Воркшоп ${fmtDate(cur.endDate, lang)} дейін жүреді`) : beginner ? t('Время пробовать разное', 'Әртүрлі бағытты байқап көретін кез') : t('Свои проекты в своём темпе', me ? 'Өз жобаң, өз қарқының' : 'Өз жобасы, өз қарқыны'),
  });
  const r = readiness(next);
  if (next) scenes.push({
    id: 'goal', ms: 5600, done: r?.done ?? 0, total: r?.total ?? 0, left: next.requirements.filter((x) => !x.done).map((x) => x.title),
    title: next.title,
    note: next.firstSession ? t(`Первый урок: ${fmtDay(next.firstSession, lang)}`, `Алғашқы сабақ: ${fmtDay(next.firstSession, lang)}`) : '',
  });
  else scenes.push({
    id: 'goal', ms: 5000, done: 0, total: 0, left: [],
    title: beginner ? 'Path' : t('Следующий воркшоп', 'Келесі воркшоп'),
    note: beginner ? t('Свои направления выбираются вместе с коучем', 'Бағыттар коучпен бірге таңдалады') : t('Выбор впереди. Поможет коуч', 'Таңдау алда. Коуч көмектеседі'),
  });
  scenes.push({ id: 'finale', ms: 0, title: MOTTO, note: s.name });
  return scenes;
}
export const speechOf = (s: Scene, lang: Language): string => {
  const t = makeT(lang);
  switch (s.id) {
    case 'hello': return `${s.name}. ${s.title}. ${s.note}`;
    case 'skills': return `${s.title}: ${s.bands.map((b) => b.label).join(', ')}. ${s.note}`;
    case 'workshops': return `${s.count} ${s.title}: ${s.names.join(', ')}`;
    case 'awards': return `${s.count} ${s.title}. ${s.note}`;
    case 'week': return `${s.title}, ${s.note}: ${s.items.join(', ')}`;
    case 'now': return `${s.title}: ${s.place}. ${s.note}`;
    case 'goal': return `${s.title}. ${s.note}. ${s.total ? t(`Готово ${s.done} из ${s.total}`, `${s.total} тапсырманың ${s.done}-і дайын`) : ''}`;
    case 'finale': return `${s.title} ${s.note}`;
  }
};
export const bandIcon = (id: SkillId) => LOOKS[id].icon;
