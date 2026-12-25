/* Готовые сообщения коучу. Только факты из журнала и расписания и собственные слова автора */
import type { Attendance, Dashboard, Language, ParentSummary, SessionItem } from '@shared/contracts';
import { attendanceLabel, fmtDay, makeT, sessionTitle } from '../i18n';

/** Занятие, которое можно отметить. text уходит в сообщение */
export type Lesson = { key: string; text: string };

const byDay = (x: { date: string; start: string; end: string; kind: SessionItem['kind']; title: string | null }, lang: Language): Lesson =>
  ({ key: x.date, text: `${fmtDay(x.date, lang)}, ${x.start}–${x.end}, ${sessionTitle(x, lang)}` });

/** Журнал, новые записи сверху */
export const journal = (records: Attendance[], lang: Language): Lesson[] =>
  [...records].reverse().map((r) => ({ key: r.date, text: `${fmtDay(r.date, lang)}, ${sessionTitle({ kind: r.mode, title: r.workshopTitle }, lang)}: ${attendanceLabel(r.status, lang)}` }));
export const upcoming = (d: Dashboard, lang: Language): Lesson[] =>
  d.sessions.filter((s) => s.date >= d.asOf && s.mark === null).slice(0, 4).map((s) => byDay(s, lang));
export const upcomingForParent = (s: NonNullable<ParentSummary['schedule']>, lang: Language): Lesson[] => s.upcoming.map((x) => byDay(x, lang));

type Parts = { coach: string; lessons: Lesson[]; words: string; lang: Language };
const letter = (coach: string, lang: Language, body: string[], sign: string | null) => {
  const t = makeT(lang);
  return [t(`Здравствуйте, ${coach}!`, `Сәлеметсіз бе, ${coach}!`), '', ...body, '', t('Спасибо!', 'Рақмет!'), ...(sign ? [sign] : [])].join('\n');
};
const list = (lessons: Lesson[]) => lessons.map((l) => `- ${l.text}`);

export const disputeText = ({ coach, lessons, words, lang, name }: Parts & { name: string }) => {
  const t = makeT(lang), own = words.trim();
  return letter(coach, lang, [
    t('Проверьте, пожалуйста, отметки в журнале посещаемости. Сейчас в приложении стоит:', 'Қатысу журналындағы белгілерді тексеріп беріңізші. Қазір қосымшада былай тұр:'),
    ...list(lessons),
    ...(own ? [t(`Как было на самом деле: ${own}`, `Шын мәнінде былай болды: ${own}`)] : []),
  ], name);
};
const reason = (words: string, lang: Language) => (words.trim() ? [makeT(lang)(`Причина: ${words.trim()}`, `Себебі: ${words.trim()}`)] : []);
export const absenceText = ({ coach, lessons, words, lang, name }: Parts & { name: string }) => {
  const t = makeT(lang), many = lessons.length > 1;
  return letter(coach, lang, [
    many ? t('Я не смогу прийти на занятия:', 'Мен мына сабақтарға келе алмаймын:') : t('Я не смогу прийти на занятие:', 'Мен мына сабаққа келе алмаймын:'),
    ...list(lessons), ...reason(words, lang),
  ], name);
};
/** Фамилии ребёнка и имени родителя в сводке нет, поэтому подписи тоже нет: об этом сказано рядом с текстом */
export const parentAbsenceText = ({ coach, lessons, words, lang, child }: Parts & { child: string }) => {
  const t = makeT(lang), many = lessons.length > 1;
  return letter(coach, lang, [
    many ? t(`Пишет родитель. ${child} не сможет прийти на занятия:`, `Сізге ата-анасы жазып отыр. ${child} мына сабақтарға келе алмайды:`)
      : t(`Пишет родитель. ${child} не сможет прийти на занятие:`, `Сізге ата-анасы жазып отыр. ${child} мына сабаққа келе алмайды:`),
    ...list(lessons), ...reason(words, lang),
  ], null);
};
