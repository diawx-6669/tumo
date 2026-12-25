/* Быстрые ответы: вопрос → тема → готовая фраза с числами из кабинета. Ни одно число здесь не считается заново */
import type { Dashboard, IsoDate, Language, NavTarget, SessionItem, Workshop, WorkshopInfo } from '@shared/contracts';
import { activityLabel, dayLong, describeAction, fmtDate, fmtDay, fmtMonth, fmtRange, makeT, placeLabel, plural, sessionTitle, subscriptionHint, subscriptionLabel, weekdayOf } from '../i18n';
import { asksNext, intentOf, languageOf, monthIn, skillIn, type Intent } from './understand';

export type Answer = {
  intent: Intent;
  /** язык ответа = язык вопроса */
  language: Language;
  /** одна прямая фраза */
  text: string;
  /** 1–3 факта «Как посчитано» */
  facts: string[];
  target: NavTarget | null;
  /** подпись кнопки, есть вместе с target */
  cta: string | null;
};
type Reply = { text: string; facts: string[]; target: NavTarget; cta: string };

const quote = (s: string) => `«${s}»`;
/** Дата с годом, если он не совпадает с учебным: у части попыток год 2025 */
export const fmtDateFull = (d: IsoDate, asOf: IsoDate, lang: Language) =>
  d.slice(0, 4) === asOf.slice(0, 4) ? fmtDate(d, lang) : lang === 'kk' ? `${d.slice(0, 4)} жылғы ${fmtDate(d, lang)}` : `${fmtDate(d, lang)} ${d.slice(0, 4)}`;
const shift = (d: IsoDate, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** null — вопрос не распознан. Тогда экран предлагает темы, а не угадывает */
export function answer(question: string, dashboard: Dashboard, language: Language): Answer | null {
  const intent = intentOf(question);
  if (!intent) return null;
  const lang = languageOf(question, language);
  return { intent, language: lang, ...REPLIES[intent](dashboard, lang, question) };
}

const day = (s: SessionItem, d: Dashboard, lang: Language) =>
  s.date === d.asOf ? makeT(lang)(`сегодня, ${fmtDate(s.date, lang)}`, `бүгін, ${fmtDate(s.date, lang)}`) : fmtDay(s.date, lang);
const pairText = (d: Dashboard, lang: Language) => `${d.learner.pair.days.map((x) => dayLong(x, lang)).join(lang === 'kk' ? ' және ' : ' и ')}, ${d.learner.pair.start}–${d.learner.pair.end}`;
const place = (w: WorkshopInfo, lang: Language) => placeLabel(w.room, w.floor, lang);
const firstLesson = (w: WorkshopInfo, lang: Language) => `${fmtDay(w.firstSession, lang)}, ${w.start}`;
const open = (w: Workshop) => w.requirements.filter((r) => r.state !== 'done');

const REPLIES: Record<Intent, (d: Dashboard, lang: Language, question: string) => Reply> = {
  now(d, lang) {
    const t = makeT(lang), s = d.nextSession;
    if (!s) return { text: t('Ближайших занятий в данных нет.', 'Деректерде жақын сабақ жоқ.'), facts: [t(`Дни и время уточни у коуча: ${d.learner.coach}.`, `Күні мен уақытын коучтан нақтыла: ${d.learner.coach}.`)], target: { screen: 'schedule' }, cta: t('Открыть расписание', 'Кестені ашу') };
    const facts = [`${sessionTitle(s, lang)}${s.leader ? t(`, ведёт ${s.leader}`, `, жүргізуші: ${s.leader}`) : ''}.`];
    if (!s.confirmed) facts.push(t(`Занятие не подтверждено, уточни у коуча: ${d.learner.coach}.`, `Сабақ расталмаған, коучтан нақтыла: ${d.learner.coach}.`));
    else if (s.kind !== 'workshop') facts.push(t('Закреплённых мест в зоне SL нет, садись на любое свободное.', 'SL аймағында бекітілген орын жоқ, бос орынға отыра бер.'));
    return {
      text: t(`Ближайшее занятие ${day(s, d, lang)}, в ${s.start}. ${placeLabel(s.room, s.floor, lang)}.`, `Жақын сабақ: ${day(s, d, lang)}, ${s.start}. ${placeLabel(s.room, s.floor, lang)}.`), facts,
      ...(s.room ? { target: { screen: 'map', roomId: s.room } as const, cta: t('Показать на схеме', 'Сызбадан көрсету') } : { target: { screen: 'schedule', date: s.date } as const, cta: t('Открыть расписание', 'Кестені ашу') }),
    };
  },
  room(d, lang, q) {
    const t = makeT(lang), w = asksNext(q) ? d.next ?? d.current : d.current ?? d.next;
    if (!w) return { text: t('Записи на воркшоп сейчас нет, поэтому и кабинета нет.', 'Қазір воркшопқа жазылмағансың, сондықтан кабинет те жоқ.'), facts: [t('Самообучение проходит в зоне SL на 3 этаже.', 'Өздік оқу 3-қабаттағы SL аймағында өтеді.')], target: { screen: 'map', roomId: 'SL' }, cta: t('Показать зону SL на схеме', 'SL аймағын сызбадан көрсету') };
    const other = w === d.current ? d.next : d.current;
    return {
      text: `${w.title}: ${place(w, lang)}.`,
      facts: [
        t('Число в расписании — это номер Workshop room.', 'Кестедегі сан — Workshop room нөмірі.'),
        w.status === 'Ongoing' ? t('Это твой текущий воркшоп.', 'Бұл — қазіргі воркшопың.') : t(`Это следующий воркшоп, первый урок ${firstLesson(w, lang)}.`, `Бұл — келесі воркшопың, алғашқы сабақ: ${firstLesson(w, lang)}.`),
        ...(other ? [`${other.title}: ${place(other, lang)}.`] : []),
      ],
      target: { screen: 'map', roomId: w.room }, cta: t('Показать на схеме', 'Сызбадан көрсету'),
    };
  },
  'self-learning'(d, lang) {
    const t = makeT(lang), s = d.sessions.find((x) => x.date >= d.asOf && x.kind === 'self-learning');
    return {
      text: t('На самообучении садись в зоне SL на 3 этаже, на любое свободное место.', 'Өздік оқуда 3-қабаттағы SL аймағына, кез келген бос орынға отыр.'),
      facts: [t('Закреплённых мест там нет. Занятость столов приложение не знает.', 'Онда бекітілген орын жоқ. Үстелдердің бос-бос еместігін қосымша білмейді.'),
        s ? t(`Ближайшее самообучение: ${day(s, d, lang)}, ${s.start}${s.confirmed ? '' : ', уточни у коуча'}.`, `Жақын өздік оқу: ${day(s, d, lang)}, ${s.start}${s.confirmed ? '' : ', коучтан нақтыла'}.`) : t('Самообучения в ближайшем расписании нет.', 'Жақын кестеде өздік оқу жоқ.')],
      target: { screen: 'map', roomId: 'SL' }, cta: t('Показать зону SL на схеме', 'SL аймағын сызбадан көрсету'),
    };
  },
  'next-workshop'(d, lang, q) {
    const t = makeT(lang), skill = skillIn(q), w = d.next;
    const toPath = { target: { screen: 'path' } as const, cta: t('Открыть мой путь', 'Менің жолымды ашу') };
    if (skill && w?.skill.id !== skill) {
      const option = d.options.find((o) => o.skill.id === skill);
      const now = d.current?.skill.id === skill ? [t(`${d.current.title} идёт сейчас.`, `${d.current.title} қазір жүріп жатыр.`)] : [];
      const booked = w ? [t(`Твой следующий воркшоп другой: ${w.title}, ${firstLesson(w, lang)}.`, `Келесі воркшопың басқа: ${w.title}, ${firstLesson(w, lang)}.`)] : [];
      return option
        ? { text: t(`Записи на ${option.title} нет, но такой вариант есть: первый урок ${firstLesson(option, lang)}.`, `${option.title} воркшопына жазылмағансың, бірақ ондай нұсқа бар: алғашқы сабақ ${firstLesson(option, lang)}.`), facts: [...now, ...booked, t(`Записывает коуч: ${d.learner.coach}.`, `Жазатын коуч: ${d.learner.coach}.`)], ...toPath }
        : { text: t('По этому направлению следующего воркшопа для тебя в данных нет.', 'Деректерде бұл бағыт бойынша саған келесі воркшоп жоқ.'), facts: [...now, ...booked, t(`Варианты подскажет коуч: ${d.learner.coach}.`, `Нұсқаларды коуч айтады: ${d.learner.coach}.`)], ...toPath };
    }
    if (!w) return {
      text: t('Записи на следующий воркшоп пока нет.', 'Келесі воркшопқа әзірге жазылмағансың.'),
      facts: [d.options.length ? t(`По твоим направлениям есть ${d.options.length} ${plural(d.options.length, 'вариант', 'варианта', 'вариантов')}. Это рекомендация, а не запись.`, `Бағыттарың бойынша ${d.options.length} нұсқа бар. Бұл — ұсыныс, жазылу емес.`) : t('Подходящих вариантов в данных нет.', 'Деректерде сәйкес нұсқа жоқ.'), t(`Записывает коуч: ${d.learner.coach}.`, `Жазатын коуч: ${d.learner.coach}.`)], ...toPath,
    };
    const missing = open(w);
    return {
      text: t(`${w.title}: первый урок ${firstLesson(w, lang)}.`, `${w.title}: алғашқы сабақ ${firstLesson(w, lang)}.`),
      facts: [`${place(w, lang)}.`, t(`Обязательные активности: принято ${w.doneCount} из ${w.totalCount}.`, `Міндетті тапсырмалар: ${w.doneCount}/${w.totalCount} қабылданды.`),
        ...(missing.length ? [t(`Осталось: ${missing.map((r) => quote(r.title)).join(', ')}.`, `Қалғаны: ${missing.map((r) => quote(r.title)).join(', ')}.`)] : [])], ...toPath,
    };
  },
  requirements(d, lang) {
    const t = makeT(lang), booked = [d.next, d.current].filter((x): x is Workshop => x !== null), w = booked.find((x) => open(x).length) ?? booked[0];
    if (!w) {
      const o = d.options[0];
      return {
        text: t('Записи на воркшоп нет, поэтому обязательного списка сейчас нет.', 'Воркшопқа жазылмағансың, сондықтан қазір міндетті тізім жоқ.'),
        facts: o ? [t(`Например, для ${o.title} принято ${o.doneCount} из ${o.totalCount}.`, `Мысалы, ${o.title} үшін ${o.doneCount}/${o.totalCount} қабылданды.`), ...(o.missing.length ? [t(`Не хватает: ${o.missing.map((m) => quote(m.title)).join(', ')}.`, `Жетпейтіні: ${o.missing.map((m) => quote(m.title)).join(', ')}.`)] : [])]
          : [t(`Что сдавать дальше, подскажет коуч: ${d.learner.coach}.`, `Әрі қарай не тапсыратыныңды коуч айтады: ${d.learner.coach}.`)],
        target: { screen: 'path' }, cta: t('Открыть мой путь', 'Менің жолымды ашу'),
      };
    }
    const missing = open(w);
    if (!missing.length) return { text: t(`Для ${w.title} всё сдано: ${w.doneCount} из ${w.totalCount}.`, `${w.title} үшін бәрі тапсырылды: ${w.doneCount}/${w.totalCount}.`), facts: [t('Активность сдана, если по ней есть хотя бы один Award.', 'Кемінде бір Award болса, тапсырма қабылданған болып саналады.')], target: { screen: 'path' }, cta: t('Открыть мой путь', 'Менің жолымды ашу') };
    return {
      text: t(`Для ${w.title} принято ${w.doneCount} из ${w.totalCount}.`, `${w.title} үшін ${w.doneCount}/${w.totalCount} қабылданды.`),
      facts: missing.slice(0, 3).map((r) => `${quote(r.title)}: ${activityLabel(r.state, lang).toLowerCase()}.`),
      target: { screen: 'path', activityId: missing[0]!.id }, cta: t(`Открыть ${quote(missing[0]!.title)}`, `${quote(missing[0]!.title)} ашу`),
    };
  },
  absences(d, lang, q) {
    const t = makeT(lang), asked = monthIn(q), all = d.attendance.overall;
    const rule = t('Считаются только отметки absent. Уважительные причины сюда не входят.', 'Тек absent белгісі есептеледі. Себепті күндер кірмейді.');
    const n = (x: number) => t(`${x} ${plural(x, 'пропуск', 'пропуска', 'пропусков')}`, `${x} рет`);
    if (asked) {
      const month = d.attendance.months.find((m) => m.month.endsWith(`-${asked}`));
      const name = fmtMonth(`2026-${asked}`, lang);
      const go = { target: (asked === '12' ? { screen: 'attendance', focus: 'december' } : { screen: 'attendance' }) as NavTarget, cta: t('Открыть журнал', 'Журналды ашу') };
      if (!month) return { text: t(`${name}: отметок в журнале нет.`, `${name}: журналда белгі жоқ.`), facts: [t(`За весь период: ${n(all.absent)}.`, `Барлық кезеңде: ${n(all.absent)} келмедің.`)], ...go };
      const dates = d.attendance.records.filter((r) => r.date.startsWith(month.month) && r.status === 'absent').map((r) => fmtDate(r.date, lang));
      return {
        text: t(`${name}: ${month.stats.absent ? n(month.stats.absent) : 'пропусков нет'}.`, `${name}: ${month.stats.absent ? `${n(month.stats.absent)} келмедің` : 'келмеген күн жоқ'}.`),
        facts: [...(dates.length ? [t(`Даты: ${dates.join(', ')}.`, `Күндері: ${dates.join(', ')}.`)] : []), rule, t(`Журнал заполнен до ${fmtDate(shift(d.asOf, -1), lang)}.`, `Журнал ${fmtDate(shift(d.asOf, -1), lang)} күніне дейін толтырылған.`)], ...go,
      };
    }
    return {
      text: t(`За весь период ${all.absent ? n(all.absent) : 'пропусков нет'}.`, `Барлық кезеңде ${all.absent ? `${n(all.absent)} келмедің` : 'келмеген күн жоқ'}.`),
      facts: [...(d.attendance.months.length ? [`${d.attendance.months.map((m) => `${fmtMonth(m.month, lang)}: ${m.stats.absent}`).join(', ')}.`] : []), rule], target: { screen: 'attendance' }, cta: t('Открыть журнал', 'Журналды ашу'),
    };
  },
  percent(d, lang) {
    const t = makeT(lang), a = d.attendance.overall, go = { target: { screen: 'attendance' } as const, cta: t('Открыть журнал', 'Журналды ашу') };
    if (a.percent === null) return { text: t('Процента пока нет: в журнале нет занятий, по которым его считают.', 'Пайыз әзірге жоқ: журналда есептейтін сабақ жоқ.'), facts: [t('Уважительные причины в расчёт не входят.', 'Себепті күндер есепке кірмейді.')], ...go };
    return {
      text: t(`Посещаемость ${a.percent}%: ${a.attended} из ${a.counted} занятий.`, `Қатысу ${a.percent}%: ${a.counted} сабақтың ${a.attended} рет келдің.`),
      facts: [
        t(`Опоздания считаются посещением, уважительные причины не считаются совсем. Весь период, а не один месяц.`, `Кешігу келген болып саналады, себепті күндер мүлде есептелмейді. Бір ай емес, бүкіл кезең алынады.`),
        `${d.attendance.months.map((m) => `${fmtMonth(m.month, lang)}: ${m.stats.percent === null ? t('нет данных', 'дерек жоқ') : `${m.stats.percent}%`}`).join(', ')}.`,
        t('Порога 70% в правилах нет. Риск Freeze зависит от посещений за 14 дней, а не от процента.', 'Ережеде 70% шегі жоқ. Freeze қаупі пайызға емес, соңғы 14 күндегі қатысуға байланысты.'),
      ], ...go,
    };
  },
  freeze(d, lang) {
    const t = makeT(lang), f = d.freeze, range = fmtRange(f.window.from, f.window.to, lang);
    const last = f.lastVisit ? [t(`Последнее посещение в журнале: ${fmtDate(f.lastVisit, lang)}.`, `Журналдағы соңғы қатысу: ${fmtDate(f.lastVisit, lang)}.`)] : [];
    const visits = t(`Посещений за ${range}: ${f.visitsInWindow}.`, `${range} аралығындағы қатысу: ${f.visitsInWindow}.`);
    if (f.status === 'Freeze') return {
      text: t(`Аккаунт в статусе Freeze. Причины и даты разморозки в данных нет, их знает коуч: ${d.learner.coach}.`, `Аккаунт Freeze күйінде. Деректерде себебі де, қайта ашылатын күні де жоқ, оны коуч біледі: ${d.learner.coach}.`),
      facts: [t('Freeze означает, что аккаунт приостановлен.', 'Freeze — аккаунт уақытша тоқтатылған деген сөз.'), visits, ...last], target: { screen: 'attendance', focus: 'risk' }, cta: t('Открыть журнал', 'Журналды ашу'),
    };
    const go = { target: { screen: 'attendance', focus: 'risk' } as const, cta: t('Показать эти 14 дней', 'Осы 14 күнді көрсету') };
    const rule = t('Правило: риск есть, если за 14 дней нет ни одного present или late. Процент не влияет.', 'Ереже: 14 күнде бірде-бір present не late болмаса, қауіп бар. Пайыз әсер етпейді.');
    return f.atRisk
      ? { text: t(`Аккаунт активен, но риск Freeze есть: за ${range} нет ни одного посещения.`, `Аккаунт белсенді, бірақ Freeze қаупі бар: ${range} аралығында бірде-бір рет келмедің.`), facts: [rule, ...last, t(`Приди на ближайшее занятие и поговори с коучем: ${d.learner.coach}.`, `Жақын сабаққа кел де, коучпен сөйлес: ${d.learner.coach}.`)], ...go }
      : { text: t('Аккаунт активен, риска Freeze сейчас нет.', 'Аккаунт белсенді, қазір Freeze қаупі жоқ.'), facts: [visits, rule, ...last], ...go };
  },
  coach(d, lang) {
    const t = makeT(lang);
    return {
      text: t(`Твой коуч: ${d.learner.coach}. Твоя пара: ${pairText(d, lang)}.`, `Коучың: ${d.learner.coach}. Сабақ күндерің: ${pairText(d, lang)}.`),
      facts: [t(`Коуч закреплён за тобой с ${fmtDateFull(d.learner.coachSince, d.asOf, lang)}.`, `Коуч саған бекітілген күн: ${fmtDateFull(d.learner.coachSince, d.asOf, lang)}.`)], target: { screen: 'schedule' }, cta: t('Открыть расписание', 'Кестені ашу'),
    };
  },
  blocked(d, lang) {
    const t = makeT(lang), list = d.activities.filter((a) => a.state === 'blocked'), a = list[0];
    const rule = t('Правило: 3 Reject и ни одного Award блокируют активность.', 'Ереже: 3 Reject және бірде-бір Award болмаса, тапсырма бұғатталады.');
    if (!a) {
      const fix = d.activities.find((x) => x.state === 'rework');
      return {
        text: t('Заблокированных активностей у тебя нет.', 'Сенде бұғатталған тапсырма жоқ.'),
        facts: [rule, ...(fix ? [t(`Нужно исправить: ${quote(fix.title)}, Reject: ${fix.rejects}.`, `Түзету керек: ${quote(fix.title)}, Reject: ${fix.rejects}.`)] : [])],
        ...(fix ? { target: { screen: 'path', activityId: fix.id } as const, cta: t('Посмотреть замечание', 'Ескертуді қарау') } : { target: { screen: 'path' } as const, cta: t('Открыть мой путь', 'Менің жолымды ашу') }),
      };
    }
    const feedback = a.attempts.at(-1)?.feedback;
    return {
      text: t(`${list.map((x) => quote(x.title)).join(', ')} заблокирована. Открыть её может только центр, напиши коучу: ${d.learner.coach}.`, `${list.map((x) => quote(x.title)).join(', ')} бұғатталған. Оны тек орталық аша алады, коучқа жаз: ${d.learner.coach}.`),
      facts: [rule, ...(feedback ? [t(`Последнее замечание: ${feedback}`, `Соңғы ескерту: ${feedback}`)] : [])], target: { screen: 'path', activityId: a.id }, cta: t('Разобрать замечания', 'Ескертулерді талдау'),
    };
  },
  participated(d, lang) {
    const t = makeT(lang), mine = d.history.filter((h) => h.status === 'Participated');
    return {
      text: t('Participated значит участие: воркшоп посещён, но пройденным не считается.', 'Participated — қатысу деген сөз: воркшопқа бардың, бірақ ол аяқталған болып есептелмейді.'),
      facts: [mine.length ? t(`У тебя с этим статусом: ${mine.map((h) => h.title).join(', ')}.`, `Сенде осы мәртебемен: ${mine.map((h) => h.title).join(', ')}.`) : t('У тебя таких воркшопов нет.', 'Сенде ондай воркшоп жоқ.'),
        t(`Пройденным считается только Complete, у тебя таких: ${d.completedCount}.`, `Тек Complete аяқталған болып саналады, сенде: ${d.completedCount}.`), ...(mine.length ? [t(`Можно ли пройти его ещё раз, скажет коуч: ${d.learner.coach}.`, `Оны қайта өтуге бола ма, коуч айтады: ${d.learner.coach}.`)] : [])],
      target: { screen: 'path' }, cta: t('Открыть мой путь', 'Менің жолымды ашу'),
    };
  },
  completed(d, lang) {
    const t = makeT(lang), done = d.history.filter((h) => h.status === 'Complete'), rest = d.history.filter((h) => !['Complete', 'Ongoing', 'Subscribed'].includes(h.status));
    return {
      text: d.completedCount ? t(`Пройдено воркшопов: ${d.completedCount}.`, `Аяқталған воркшоптар: ${d.completedCount}.`) : t('Пройденных воркшопов пока нет.', 'Аяқталған воркшоп әзірге жоқ.'),
      facts: [...(done.length ? [`${done.map((h) => h.title).join(', ')}.`] : []), t('Считается только статус Complete.', 'Тек Complete мәртебесі есептеледі.'),
        ...rest.slice(0, 1).map((h) => `${h.title}: ${subscriptionLabel(h.status, lang).toLowerCase()}. ${subscriptionHint(h.status, lang)}`)],
      ...(done.length ? { target: { screen: 'family' } as const, cta: t('Сделать карточку для школы', 'Мектепке карточка жасау') } : { target: { screen: 'path' } as const, cta: t('Открыть мой путь', 'Менің жолымды ашу') }),
    };
  },
  schedule(d, lang, q) {
    const t = makeT(lang), from = shift(d.asOf, 1 - weekdayOf(d.asOf) + (asksNext(q) ? 7 : 0)), to = shift(from, 6);
    const list = d.sessions.filter((s) => s.date >= from && s.date <= to), range = fmtRange(from, to, lang);
    return {
      text: list.length ? t(`${range}: ${list.map((s) => `${dayLong(s.weekday, lang)} ${s.start}`).join(', ')}.`, `${range}: ${list.map((s) => `${dayLong(s.weekday, lang)} ${s.start}`).join(', ')}.`) : t(`${range}: занятий в данных нет.`, `${range}: деректерде сабақ жоқ.`),
      facts: list.length ? list.map((s) => `${fmtDate(s.date, lang)}: ${sessionTitle(s, lang)}. ${placeLabel(s.room, s.floor, lang)}${s.confirmed ? '' : t(', уточни у коуча', ', коучтан нақтыла')}.`) : [t(`Обычная пара: ${pairText(d, lang)}.`, `Әдеттегі күндерің: ${pairText(d, lang)}.`)],
      target: { screen: 'schedule', date: from < d.asOf ? d.asOf : from }, cta: t('Открыть расписание', 'Кестені ашу'),
    };
  },
  friends(d, lang) {
    const t = makeT(lang), incoming = d.requests.filter((r) => r.direction === 'incoming'), outgoing = d.requests.filter((r) => r.direction === 'outgoing');
    return {
      text: d.friends.length ? t(`Друзей: ${d.friends.length}.`, `Достарың: ${d.friends.length}.`) : t('Принятых друзей пока нет.', 'Қабылданған дос әзірге жоқ.'),
      facts: [t(`Заявок тебе: ${incoming.length}, от тебя: ${outgoing.length}. Пока заявка не принята, другом она не считается.`, `Саған келген өтінім: ${incoming.length}, сен жіберген: ${outgoing.length}. Өтінім қабылданбайынша, дос болып саналмайды.`),
        t('Друг не видит твои пропуски, замечания и статус. Общую пару он увидит, только если вы оба это разрешили.', 'Досың келмеген күндеріңді, ескертулер мен мәртебеңді көрмейді. Ортақ сабақ уақытын екеуің де рұқсат берсеңдер ғана көреді.')],
      target: { screen: 'friends' }, cta: t('Открыть друзей', 'Достарды ашу'),
    };
  },
  'friends-now': (d, lang) => {
    const t = makeT(lang);
    return {
      text: t('Кто сейчас в центре, приложение не знает: таких данных нет.', 'Қазір орталықта кім бар екенін қосымша білмейді: ондай дерек жоқ.'),
      facts: [t(`Журнал заканчивается ${fmtDate(shift(d.asOf, -1), lang)}, и чужие посещения в нём не показываются.`, `Журнал ${fmtDate(shift(d.asOf, -1), lang)} күні аяқталады, ал басқалардың қатысуы көрсетілмейді.`)],
      target: { screen: 'friends' }, cta: t('Открыть друзей', 'Достарды ашу'),
    };
  },
  parents: (_, lang) => {
    const t = makeT(lang);
    return {
      text: t('Родители видят только те разделы, которые ты включишь в ссылке.', 'Ата-анаң сен сілтемеде қосқан бөлімдерді ғана көреді.'),
      facts: [t('Можно включить успехи, посещаемость, расписание и коуча.', 'Жетістіктерді, қатысуды, кестені және коучты қосуға болады.'), t('Друзей, замечания, попытки и пароль не видно никогда.', 'Достарың, ескертулер, әрекеттер мен құпиясөз ешқашан көрінбейді.'), t('Ссылку можно отозвать в любой момент.', 'Сілтемені кез келген уақытта жабуға болады.')],
      target: { screen: 'family' }, cta: t('Настроить доступ родителей', 'Ата-ана қолжетімділігін баптау'),
    };
  },
  protect: (_, lang) => {
    const t = makeT(lang);
    return {
      text: t('Смени пароль в профиле: остальные входы закроются сразу.', 'Профильде құпиясөзді ауыстыр: басқа кірулер бірден жабылады.'),
      facts: [t('Новый пароль должен быть от 8 символов и без твоего имени.', 'Жаңа құпиясөз кемінде 8 таңбадан тұрсын, атың болмасын.'), t('Родителям пароль не нужен, для них есть отдельная ссылка.', 'Ата-анаңа құпиясөз керек емес, оларға бөлек сілтеме бар.')],
      target: { screen: 'profile' }, cta: t('Открыть профиль', 'Профильді ашу'),
    };
  },
  path(d, lang) {
    const t = makeT(lang), go = { target: { screen: 'path' } as const, cta: t('Открыть мой путь', 'Менің жолымды ашу') };
    if (!d.onboarding) return { text: t('Онбординг у тебя уже пройден.', 'Онбордингтен өтіп қойғансың.'), facts: [t(`Твои направления: ${d.learner.skills.map((s) => s.ru).join(', ')}.`, `Бағыттарың: ${d.learner.skills.map((s) => s.kk).join(', ')}.`)], ...go };
    return {
      text: t(`Сколько осталось до Path, сказать нельзя: в правилах нет точного числа. Когда переходить, решает коуч: ${d.learner.coach}.`, `Path-қа дейін қанша қалғанын айту мүмкін емес: ережеде нақты сан жоқ. Қашан өтетініңді коуч шешеді: ${d.learner.coach}.`),
      facts: [t(`Вводные активности приняты в ${d.onboarding.triedSkills.length} из ${d.onboarding.total} направлений.`, `Кіріспе тапсырмалары қабылданған бағыттар: ${d.onboarding.triedSkills.length}/${d.onboarding.total}.`), ...(d.onboarding.triedSkills.length ? [`${d.onboarding.triedSkills.map((s) => s[lang]).join(', ')}.`] : [])], ...go,
    };
  },
  chat: (d, lang) => {
    const t = makeT(lang);
    return {
      text: t('Чата в этом приложении нет, поэтому заблокировать человека в нём здесь нельзя.', 'Бұл қосымшада чат жоқ, сондықтан адамды мұнда бұғаттау мүмкін емес.'),
      facts: [t('Незнакомую заявку в друзья можно скрыть.', 'Бейтаныс адамның достық өтінімін жасыруға болады.'), t(`Если тебе пишут неприятное, скажи взрослым и коучу: ${d.learner.coach}.`, `Жағымсыз нәрсе жазса, үлкендерге және коучқа айт: ${d.learner.coach}.`)], target: { screen: 'friends' }, cta: t('Открыть заявки', 'Өтінімдерді ашу'),
    };
  },
  step(d, lang) {
    const a = describeAction(d.nextAction, lang);
    return { text: `${a.title}. ${a.text}`, facts: a.why.slice(0, 3), target: d.nextAction.target, cta: a.cta };
  },
};

/** Подсказки под состояние ученика. Каждая — обычный вопрос, который проходит через answer() */
export function suggestions(d: Dashboard, language: Language): string[] {
  const t = makeT(language);
  const q = {
    freeze: t('Почему Freeze?', 'Неге Freeze?'), risk: t('Есть ли у меня риск Freeze?', 'Менде Freeze қаупі бар ма?'), december: t('Сколько пропусков в декабре?', 'Желтоқсанда қанша сабақ қалдырдым?'),
    coach: t('Кто мой коуч?', 'Менің коучым кім?'), blocked: t('Что делать с заблокированной активностью?', 'Бұғатталған тапсырманы не істеймін?'), submit: t('Что осталось сдать?', 'Нені тапсыруым керек?'),
    next: t('Когда следующий воркшоп?', 'Келесі воркшопым қашан?'), now: t('Куда мне идти?', 'Қайда баруым керек?'), path: t('Сколько осталось до Path?', 'Path-қа дейін қанша қалды?'),
    sl: t('Где сидеть на самообучении?', 'Өздік оқуда қайда отырамын?'), part: t('Что значит Participated?', 'Participated деген не?'), percent: t('Какая у меня посещаемость?', 'Қатысу пайызым қандай?'), parents: t('Что видят родители?', 'Ата-анам не көреді?'),
  };
  const has = (state: string) => d.activities.some((a) => a.state === state);
  if (d.learner.status === 'Freeze') return [q.freeze, q.coach, q.december, q.percent, q.parents];
  if (d.onboarding) return [q.path, q.now, q.sl, q.coach, q.december];
  return [
    ...(d.freeze.atRisk ? [q.risk] : []), ...(has('blocked') ? [q.blocked] : []), q.now, q.next,
    ...([d.next, d.current].some((w) => w && w.doneCount < w.totalCount) ? [q.submit] : []), q.december,
    ...(d.history.some((h) => h.status === 'Participated') ? [q.part] : []), q.percent, q.parents,
  ].slice(0, 6);
}
