/* Чистые функции модуля «Семья»: без DOM и без запросов, поэтому проверяются тестами напрямую */
import type { Dashboard, ErrorCode, IsoDate, Language, ParentSummary, ShareCreate, ShareInfo, ShareSection, ShareSections } from '@shared/contracts';
import { dayLong, errorText, fmtMonth, makeT, plural, type T } from '../i18n';
import type { IconName, Tone } from '../ui';

export const SECTIONS: ShareSection[] = ['progress', 'attendance', 'schedule', 'coach'];
export const PIN = /^\d{4}$/;
export const TERMS = [24, 168, 720] as const;

export const sectionName = (s: ShareSection, t: T) => ({
  progress: t('Успехи', 'Жетістіктер'), attendance: t('Посещаемость', 'Сабаққа қатысу'), schedule: t('Расписание', 'Кесте'), coach: t('Коуч', 'Коуч'),
})[s];
export const sectionHint = (s: ShareSection, t: T) => ({
  progress: t('Воркшопы и обязательные активности: сдано или нет', 'Воркшоптар мен міндетті тапсырмалар: тапсырылды ма, жоқ па'),
  attendance: t('Процент, месяцы и предупреждение о Freeze', 'Пайыз, айлар және Freeze туралы ескерту'),
  schedule: t('Дни, часы и ближайшие занятия с кабинетом', 'Күндер, сағаттар және жақын сабақтардың кабинеті'),
  coach: t('Имя твоего коуча', 'Коучыңның аты'),
})[s];
export const termName = (hours: number, t: T) => (hours === 24 ? t('1 день', '1 күн') : hours === 168 ? t('7 дней', '7 күн') : t('30 дней', '30 күн'));

export const shareStateView = (s: ShareInfo['state'], t: T): { tone: Tone; icon: IconName; name: string } => ({
  active: { tone: 'ok' as const, icon: 'check' as const, name: t('Работает', 'Жұмыс істейді') },
  expired: { tone: 'wait' as const, icon: 'clock' as const, name: t('Срок закончился', 'Мерзімі бітті') },
  revoked: { tone: 'none' as const, icon: 'cross' as const, name: t('Отозвана', 'Жабылған') },
  locked: { tone: 'bad' as const, icon: 'lock' as const, name: t('Закрыта: 5 неверных кодов', 'Жабық: код 5 рет қате') },
})[s];

/** Токен из полного адреса, из сообщения с адресом внутри или вставленный отдельно */
export function extractToken(text: string): string | null {
  const s = text.trim();
  return /\/family#([\w-]{20,200})/.exec(s)?.[1] ?? /^#?([\w-]{20,200})$/.exec(s)?.[1] ?? null;
}

export type ShareDraft = { label: string; sections: ShareSections; hours: number; usePin: boolean; pin: string };
export type DraftProblem = 'label' | 'sections' | 'pin';
export const draftProblems = (d: ShareDraft): DraftProblem[] => [
  ...(d.label.trim() ? [] : ['label' as const]),
  ...(SECTIONS.some((s) => d.sections[s]) ? [] : ['sections' as const]),
  ...(d.usePin && !PIN.test(d.pin) ? ['pin' as const] : []),
];
export const draftToCreate = (d: ShareDraft): ShareCreate => ({ label: d.label.trim(), sections: d.sections, hours: d.hours, pin: d.usePin ? d.pin : null });

/** Сводка открывается на последней закончившейся неделе: текущая ещё не показательна */
export const defaultWeek = (s: Pick<ParentSummary, 'weeks' | 'asOf'>): IsoDate | null => (s.weeks.find((w) => w.to < s.asOf) ?? s.weeks[0])?.from ?? null;

/** «вторник и пятница» */
export const joinDays = (days: Parameters<typeof dayLong>[0][], lang: Language) => {
  const names = days.map((d) => dayLong(d, lang));
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${lang === 'kk' ? 'және' : 'и'} ${names.at(-1)}`;
};
/** Цикл в данных записан по-русски («Ноябрь»). Незнакомое значение оставляем как есть */
export const cycleName = (cycle: string, lang: Language) => {
  for (let m = 1; m <= 12; m++) { const key = `2026-${String(m).padStart(2, '0')}`; if (fmtMonth(key, 'ru') === cycle) return fmtMonth(key, lang); }
  return cycle;
};
export const visitsText = (v: { attended: number; counted: number }, lang: Language) =>
  lang === 'kk' ? `${v.counted} сабақтың ${v.attended} рет келді` : `${v.attended} из ${v.counted} ${plural(v.counted, 'занятия', 'занятий', 'занятий')}`;

type Problem = { code: ErrorCode; retryAfterSec?: number; attemptsLeft?: number };
/** Общие тексты ошибок обращены к ученику на «ты», родителю нужны свои */
export function parentError(e: Problem, lang: Language): string {
  const t = makeT(lang);
  switch (e.code) {
    case 'INTERNAL': return t('Сервер не ответил. Попробуйте ещё раз.', 'Сервер жауап бермеді. Қайталап көріңіз.');
    case 'BAD_REQUEST': return t('Проверьте, что ссылка или код введены целиком.', 'Сілтеме не код толық енгізілгенін тексеріңіз.');
    case 'UNAUTHENTICATED': return t('Доступ на этом устройстве закончился. Откройте ссылку ещё раз.', 'Бұл құрылғыдағы қолжетімділік аяқталды. Сілтемені қайта ашыңыз.');
    case 'TOO_MANY_ATTEMPTS': return t(`Слишком много попыток. Подождите ${e.retryAfterSec ?? 60} с.`, `Әрекет тым көп болды. ${e.retryAfterSec ?? 60} с күтіңіз.`);
    default: return errorText(e, lang);
  }
}
/** Те же ошибки ссылок, но для владельца: он отзывал её сам */
export function studentError(e: Problem, lang: Language): string {
  return e.code === 'SHARE_REVOKED' ? makeT(lang)('Эта ссылка уже отозвана. Создай новую.', 'Бұл сілтеме жабылған. Жаңасын жаса.') : errorText(e, lang);
}

export type ClosedCode = 'SHARE_EXPIRED' | 'SHARE_REVOKED' | 'SHARE_LOCKED' | 'SHARE_NOT_FOUND';
export const isClosed = (c: ErrorCode): c is ClosedCode => c === 'SHARE_EXPIRED' || c === 'SHARE_REVOKED' || c === 'SHARE_LOCKED' || c === 'SHARE_NOT_FOUND';
export const closedView = (code: ClosedCode, t: T): { icon: IconName; title: string; what: string; next: string } => ({
  SHARE_EXPIRED: {
    icon: 'clock' as const, title: t('Срок ссылки закончился', 'Сілтеменің мерзімі бітті'),
    what: t('Ребёнок открывал доступ на ограниченное время, и оно вышло.', 'Бала қолжетімділікті белгілі бір мерзімге ашқан еді, ол аяқталды.'),
    next: t('Попросите ребёнка продлить доступ. Заработает эта же ссылка, новая не нужна.', 'Баладан мерзімін ұзартуды сұраңыз. Осы сілтеме қайта ашылады, жаңасы керек емес.'),
  },
  SHARE_REVOKED: {
    icon: 'cross' as const, title: t('Эта ссылка больше не действует', 'Бұл сілтеме енді жұмыс істемейді'),
    what: t('Ребёнок закрыл доступ или заменил адрес новым.', 'Бала қолжетімділікті жапты немесе мекенжайды жаңасына ауыстырды.'),
    next: t('Попросите ребёнка прислать новую ссылку.', 'Баладан жаңа сілтеме жіберуін сұраңыз.'),
  },
  SHARE_LOCKED: {
    icon: 'lock' as const, title: t('Ссылка закрыта после 5 неверных кодов', 'Код 5 рет қате енгізіліп, сілтеме жабылды'),
    what: t('Так данные ребёнка защищены от подбора кода.', 'Баланың деректері кодты теріп табудан осылай қорғалады.'),
    next: t('Попросите ребёнка выдать новый адрес и уточните код.', 'Баладан жаңа мекенжай сұрап, кодты нақтылаңыз.'),
  },
  SHARE_NOT_FOUND: {
    icon: 'link' as const, title: t('Такой ссылки нет', 'Мұндай сілтеме жоқ'),
    what: t('Скорее всего, адрес скопирован не целиком.', 'Мекенжай толық көшірілмеген болуы мүмкін.'),
    next: t('Скопируйте ссылку из сообщения ещё раз и вставьте её сюда.', 'Хабарламадағы сілтемені қайта көшіріп, осында қойыңыз.'),
  },
})[code];

/** Карточка для школы. Берём только имя, пройденные воркшопы и принятые активности, остального кабинета здесь нет */
export type Achievement = { name: string; asOf: IsoDate; kind: 'workshops' | 'activities' | 'empty'; count: number; items: { title: string; cycle: string | null }[] };
export function achievementOf(d: Dashboard): Achievement {
  const base = { name: `${d.learner.firstName} ${d.learner.lastName}`, asOf: d.asOf };
  const done = d.history.filter((h) => h.status === 'Complete');
  if (done.length) return { ...base, kind: 'workshops', count: d.completedCount, items: done.map((h) => ({ title: h.title, cycle: h.cycle })) };
  const accepted = d.activities.filter((a) => a.state === 'done');
  return { ...base, kind: accepted.length ? 'activities' : 'empty', count: accepted.length, items: accepted.map((a) => ({ title: a.title, cycle: null })) };
}
export const achievementHeading = (a: Achievement, lang: Language) => {
  const t = makeT(lang);
  return a.kind === 'workshops'
    ? t(`${plural(a.count, 'Пройден', 'Пройдено', 'Пройдено')} ${a.count} ${plural(a.count, 'воркшоп', 'воркшопа', 'воркшопов')}`, `${a.count} воркшоп аяқталды`)
    : t(`${plural(a.count, 'Принята', 'Принято', 'Принято')} ${a.count} ${plural(a.count, 'активность', 'активности', 'активностей')} самообучения`, `Өздік оқудың ${a.count} тапсырмасы қабылданды`);
};
/** Перенос по словам для canvas. measure возвращает ширину строки */
export function wrapText(text: string, max: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > max) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
