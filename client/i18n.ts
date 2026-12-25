import { createContext, useContext } from 'react';
import type { ActivityState, AttendanceStatus, ErrorCode, IsoDate, Language, NextAction, RoomId, SessionItem, SubscriptionStatus, Weekday } from '@shared/contracts';

/** Перевод рядом с местом использования: t('по-русски', 'қазақша') */
export type T = (ru: string, kk: string) => string;
export const makeT = (lang: Language): T => (ru, kk) => (lang === 'kk' ? kk : ru);
export const LangContext = createContext<Language>('ru');
export const useLang = () => useContext(LangContext);
export const useT = (): T => makeT(useLang());

const MONTHS_GEN = {
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  kk: ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'],
};
const MONTHS = {
  ru: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  kk: ['Қаңтар', 'Ақпан', 'Наурыз', 'Сәуір', 'Мамыр', 'Маусым', 'Шілде', 'Тамыз', 'Қыркүйек', 'Қазан', 'Қараша', 'Желтоқсан'],
};
const DAYS = {
  ru: ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'],
  kk: ['дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі', 'жексенбі'],
};
const DAYS_SHORT = { ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], kk: ['Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сн', 'Жс'] };

const parts = (d: IsoDate) => { const [y, m, day] = d.split('-').map(Number); return { y: y!, m: m! - 1, day: day! }; };
export const weekdayOf = (d: IsoDate): Weekday => (((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1) as Weekday;
/** «22 декабря» */
export const fmtDate = (d: IsoDate, lang: Language) => { const p = parts(d); return `${p.day} ${MONTHS_GEN[lang][p.m]}`; };
/** «вторник, 22 декабря» */
export const fmtDay = (d: IsoDate, lang: Language) => `${DAYS[lang][weekdayOf(d) - 1]}, ${fmtDate(d, lang)}`;
/** «14–20 декабря», «30 ноября – 6 декабря» */
export const fmtRange = (a: IsoDate, b: IsoDate, lang: Language) =>
  a.slice(0, 7) === b.slice(0, 7) ? `${parts(a).day}–${fmtDate(b, lang)}` : `${fmtDate(a, lang)} – ${fmtDate(b, lang)}`;
/** 'YYYY-MM' → «Декабрь» */
export const fmtMonth = (month: string, lang: Language) => MONTHS[lang][Number(month.slice(5, 7)) - 1]!;
export const dayShort = (w: Weekday, lang: Language) => DAYS_SHORT[lang][w - 1]!;
export const dayLong = (w: Weekday, lang: Language) => DAYS[lang][w - 1]!;
export const fmtPair = (p: { days: Weekday[]; start: string; end: string }, lang: Language) => `${p.days.map((d) => dayShort(d, lang)).join(', ')} ${p.start}–${p.end}`;
/** Настоящее время (срок ссылки, вход) в часовом поясе устройства */
export const fmtMoment = (iso: string, lang: Language) => {
  const d = new Date(iso);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getDate()} ${MONTHS_GEN[lang][d.getMonth()]}, ${hm}`;
};
/** Русские формы числа: plural(2, 'пропуск', 'пропуска', 'пропусков') */
export const plural = (n: number, one: string, few: string, many: string) => {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
};

export const roomLabel = (room: RoomId | null, lang: Language): string => {
  if (!room) return lang === 'kk' ? 'Орны көрсетілмеген' : 'Место не указано';
  if (room === 'SL' || room === 'SL2') return lang === 'kk' ? 'SL аймағы' : 'Зона SL';
  if (room === 'Кафе') return 'Кафе';
  return `Workshop room ${room}`;
};
export const floorLabel = (floor: number, lang: Language) => (lang === 'kk' ? `${floor}-қабат` : `${floor} этаж`);
/** «8–21 декабря» и «3 этаж» не рвутся на переносе строки. Только для показа: сравнивать нужно обычный текст */
export const keep = (s: string) => s.replace(/–(?=\S)/g, '–\u2060').replace(/(\d) (?=этаж)/g, '$1\u00a0').replace(/(\d)-(?=қабат)/g, '$1-\u2060');
export const placeLabel = (room: RoomId | null, floor: number | null, lang: Language) => (room && floor ? `${roomLabel(room, lang)}, ${floorLabel(floor, lang)}` : roomLabel(room, lang));

export const sessionTitle = (s: Pick<SessionItem, 'kind' | 'title'>, lang: Language): string => {
  if (s.title) return s.title;
  const k = { workshop: ['Воркшоп', 'Воркшоп'], 'self-learning': ['Самообучение', 'Өздік оқу'], onboarding: ['Онбординг', 'Онбординг'], regular: ['Обычная пара', 'Әдеттегі сабақ'] }[s.kind]!;
  return k[lang === 'kk' ? 1 : 0]!;
};

type Pair = [ru: string, kk: string];
const L = (p: Pair, lang: Language) => p[lang === 'kk' ? 1 : 0];

const ATTENDANCE: Record<AttendanceStatus, Pair> = { present: ['Посещение', 'Сабақта болды'], late: ['Опоздание', 'Кешікті'], absent: ['Пропуск', 'Келмеді'], excused: ['Уважительная причина', 'Себепті'] };
export const attendanceLabel = (s: AttendanceStatus, lang: Language) => L(ATTENDANCE[s], lang);

const ACTIVITY: Record<ActivityState, Pair> = {
  done: ['Принято', 'Қабылданды'], pending: ['На проверке', 'Тексерілуде'], rework: ['Нужно исправить', 'Түзету керек'],
  blocked: ['Заблокировано', 'Бұғатталған'], todo: ['Ещё не сдано', 'Әлі тапсырылмаған'],
};
export const activityLabel = (s: ActivityState, lang: Language) => L(ACTIVITY[s], lang);

const SUBSCRIPTION: Record<SubscriptionStatus, { name: Pair; hint: Pair }> = {
  Complete: { name: ['Пройден', 'Аяқталды'], hint: ['Воркшоп засчитан как пройденный.', 'Воркшоп аяқталған болып есептеледі.'] },
  Participated: { name: ['Участие', 'Қатысу'], hint: ['Это не плохо, но и не «пройден»: участие есть, а в счёт завершённых воркшоп не входит.', 'Жаман емес, бірақ «аяқталды» дегенді білдірмейді: қатысқансың, ал аяқталған воркшоптар санына кірмейді.'] },
  Incomplete: { name: ['Не завершён', 'Аяқталмаған'], hint: ['Воркшоп начат, но не закончен.', 'Воркшоп басталған, бірақ аяқталмаған.'] },
  Withdrawn: { name: ['Прекращён', 'Тоқтатылған'], hint: ['Участие прекращено до конца цикла.', 'Қатысу цикл біткенге дейін тоқтатылды.'] },
  Ongoing: { name: ['Идёт сейчас', 'Қазір жүріп жатыр'], hint: ['Твой текущий воркшоп.', 'Қазіргі воркшопың.'] },
  Subscribed: { name: ['Запись есть', 'Жазылғансың'], hint: ['Твой следующий воркшоп.', 'Келесі воркшопың.'] },
};
export const subscriptionLabel = (s: SubscriptionStatus, lang: Language) => L(SUBSCRIPTION[s].name, lang);
export const subscriptionHint = (s: SubscriptionStatus, lang: Language) => L(SUBSCRIPTION[s].hint, lang);

/** Один текст рекомендации для главной, помощника и проверок. why — факты под кнопкой «Почему?» */
export function describeAction(a: NextAction, lang: Language): { title: string; text: string; cta: string; why: string[] } {
  const t = makeT(lang);
  switch (a.code) {
    case 'FROZEN': return {
      title: t('Аккаунт в статусе Freeze', 'Аккаунт Freeze күйінде'),
      text: t(`Причину и дату разморозки знает твой коуч: ${a.coach}.`, `Себебі мен қайта ашылатын күнін коучың біледі: ${a.coach}.`),
      cta: t('Посмотреть журнал', 'Журналды қарау'),
      why: [t('Freeze указан в карточке ученика. Приложение статус не меняет.', 'Freeze оқушы картасында көрсетілген. Қосымша мәртебені өзгертпейді.'), t('Даты разморозки в данных нет, поэтому мы её не обещаем.', 'Деректерде қайта ашылу күні жоқ, сондықтан оны уәде етпейміз.')],
    };
    case 'AT_RISK': return {
      title: t('Приди на ближайшее занятие', 'Жақын сабаққа кел'),
      text: t(`За ${fmtRange(a.from, a.to, lang)} нет ни одного посещения. Это риск Freeze.`, `${fmtRange(a.from, a.to, lang)} аралығында бірде-бір рет келмедің. Бұл Freeze қаупі.`),
      cta: t('Показать пропуски', 'Келмеген күндерді көрсету'),
      why: [
        t(`Правило: риск есть, если за 14 дней нет ни одного present или late. Окно: ${fmtRange(a.from, a.to, lang)}.`, `Ереже: 14 күнде бірде-бір present не late болмаса, қауіп бар. Аралық: ${fmtRange(a.from, a.to, lang)}.`),
        a.missed.length ? t(`Пропуски: ${a.missed.map((d) => fmtDate(d, lang)).join(', ')}.`, `Келмеген күндер: ${a.missed.map((d) => fmtDate(d, lang)).join(', ')}.`) : t('Занятий с отметкой в этом окне нет.', 'Бұл аралықта белгіленген сабақ жоқ.'),
        t('Процент посещаемости на риск не влияет.', 'Қатысу пайызы қауіпке әсер етпейді.'),
      ],
    };
    case 'BLOCKED': return {
      title: t(`«${a.activityTitle}» заблокирована`, `«${a.activityTitle}» бұғатталған`),
      text: t(`Три Reject без принятой попытки. Открыть её поможет коуч: ${a.coach}.`, `Үш рет Reject, қабылданған әрекет жоқ. Ашуға коуч көмектеседі: ${a.coach}.`),
      cta: t('Разобрать замечания', 'Ескертулерді талдау'),
      why: [t('Правило: 3 Reject и ни одного Award блокируют активность.', 'Ереже: 3 Reject және бірде-бір Award болмаса, тапсырма бұғатталады.'), t(`Последнее замечание: ${a.feedback}`, `Соңғы ескерту: ${a.feedback}`)],
    };
    case 'FIX': case 'SUBMIT': case 'WAIT': {
      const progress = t(`Для ${a.workshopTitle} принято ${a.done} из ${a.total}.`, `${a.workshopTitle} үшін қабылданғаны: ${a.done}/${a.total}.`);
      const why = [t(`Активность обязательна для ${a.workshopTitle}.`, `Бұл тапсырма ${a.workshopTitle} үшін міндетті.`), progress];
      if (a.code === 'FIX') return { title: t(`Исправь «${a.activityTitle}»`, `«${a.activityTitle}» тапсырмасын түзет`), text: progress, cta: t('Как исправить', 'Қалай түзетемін'), why: a.feedback ? [...why, t(`Замечание: ${a.feedback}`, `Ескерту: ${a.feedback}`)] : why };
      if (a.code === 'SUBMIT') return { title: t(`Сдай «${a.activityTitle}»`, `«${a.activityTitle}» тапсыр`), text: progress, cta: t('Открыть активность', 'Тапсырманы ашу'), why: [...why, t('Попыток по ней ещё нет.', 'Бұл тапсырма бойынша әрекет әлі жоқ.')] };
      return { title: t(`«${a.activityTitle}» на проверке`, `«${a.activityTitle}» тексерілуде`), text: t(`Сдавать ещё раз не нужно. ${progress}`, `Қайта тапсырудың қажеті жоқ. ${progress}`), cta: t('Посмотреть попытку', 'Әрекетті қарау'), why };
    }
    case 'READY': return {
      title: t(`К ${a.workshopTitle} всё сдано`, `${a.workshopTitle} үшін бәрі тапсырылды`),
      text: t(`Первый урок: ${fmtDay(a.date, lang)}, ${a.start}. ${placeLabel(a.room, a.floor, lang)}.`, `Алғашқы сабақ: ${fmtDay(a.date, lang)}, ${a.start}. ${placeLabel(a.room, a.floor, lang)}.`),
      cta: t('Показать на схеме', 'Сызбадан көрсету'),
      why: [t('Запись в статусе Subscribed.', 'Жазылу мәртебесі: Subscribed.'), t(`Обязательные активности приняты: ${a.total} из ${a.total}.`, `Міндетті тапсырмалар қабылданды: ${a.total}/${a.total}.`)],
    };
    case 'ONBOARDING': return {
      title: t('Попробуй ещё одно направление', 'Тағы бір бағытты байқап көр'),
      text: t(`Вводные активности приняты в ${a.tried} из ${a.total} направлений.`, `Кіріспе тапсырмалары қабылданған бағыттар: ${a.tried}/${a.total}.`),
      cta: t('Открыть направления', 'Бағыттарды ашу'),
      why: [t(`Когда выбирать четыре направления и переходить дальше, решает коуч: ${a.coach}.`, `Төрт бағытты таңдап, әрі қарай қашан өтетініңді коуч шешеді: ${a.coach}.`), t('Точного числа активностей для перехода в правилах нет.', 'Ережеде өту үшін қажет тапсырмалардың нақты саны жоқ.')],
    };
    case 'CHOOSE': return {
      title: t('Выбери следующий воркшоп', 'Келесі воркшопты таңда'),
      text: t(`Записи на новый цикл нет. По твоим направлениям есть ${a.options} ${plural(a.options, 'вариант', 'варианта', 'вариантов')}.`, `Жаңа циклге жазылмағансың. Бағыттарың бойынша нұсқалар: ${a.options}.`),
      cta: t('Сравнить варианты', 'Нұсқаларды салыстыру'),
      why: [t('В данных нет записи со статусом Subscribed.', 'Деректерде Subscribed мәртебелі жазылу жоқ.'), t(`Это рекомендация. Записывает коуч: ${a.coach}.`, `Бұл ұсыныс қана. Коуч жазады: ${a.coach}.`)],
    };
  }
}

const ERRORS: Record<ErrorCode, Pair> = {
  BAD_REQUEST: ['Проверь заполненные поля.', 'Толтырылған өрістерді тексер.'],
  INVALID_CREDENTIALS: ['Логин или пароль не подходят.', 'Логин немесе құпиясөз сәйкес келмейді.'],
  TOO_MANY_ATTEMPTS: ['Слишком много попыток.', 'Әрекет тым көп болды.'],
  UNAUTHENTICATED: ['Сессия закончилась. Войди ещё раз.', 'Сессия аяқталды. Қайта кір.'],
  FORBIDDEN: ['Действие отклонено. Обнови страницу.', 'Әрекет қабылданбады. Бетті жаңарт.'],
  NOT_FOUND: ['Не нашли такую запись.', 'Мұндай жазба табылмады.'],
  WEAK_PASSWORD: ['Нужно не меньше 8 символов, из них хотя бы 4 разных. Твоё имя и прежний пароль не подойдут.', 'Кемінде 8 таңба керек, оның кемінде 4-і әртүрлі болсын. Атың мен бұрынғы құпиясөзің жарамайды.'],
  LIMIT_REACHED: ['Уже 10 активных ссылок. Отзови ненужные.', 'Белсенді сілтеме 10-ға жетті. Қажет емесін өшір.'],
  SHARE_NOT_FOUND: ['Такой ссылки нет. Проверь, что она скопирована целиком.', 'Мұндай сілтеме жоқ. Толық көшірілгенін тексеріңіз.'],
  SHARE_EXPIRED: ['Срок ссылки закончился. Попросите у ребёнка новую.', 'Сілтеменің мерзімі бітті. Баладан жаңасын сұраңыз.'],
  SHARE_REVOKED: ['Ребёнок закрыл эту ссылку. Попросите у него новую.', 'Бала бұл сілтемені жапты. Одан жаңасын сұраңыз.'],
  SHARE_LOCKED: ['Код ввели неверно 5 раз, ссылка закрыта. Попросите у ребёнка новую.', 'Код 5 рет қате енгізілді, сілтеме жабылды. Баладан жаңасын сұраңыз.'],
  PIN_REQUIRED: ['Введите код из 4 цифр.', '4 саннан тұратын кодты енгізіңіз.'],
  PIN_INVALID: ['Код не подходит.', 'Код сәйкес келмейді.'],
  INTERNAL: ['Сервер не ответил. Попробуй ещё раз.', 'Сервер жауап бермеді. Қайталап көр.'],
};
export const errorText = (e: { code: ErrorCode; retryAfterSec?: number; attemptsLeft?: number }, lang: Language) => {
  const t = makeT(lang);
  let s = L(ERRORS[e.code] ?? ERRORS.INTERNAL, lang);
  if (e.retryAfterSec) s += t(` Подожди ${e.retryAfterSec} с.`, ` ${e.retryAfterSec} с күте тұр.`);
  if (e.attemptsLeft) s += t(` Осталось попыток: ${e.attemptsLeft}.`, ` Қалған әрекет: ${e.attemptsLeft}.`);
  return s;
};
