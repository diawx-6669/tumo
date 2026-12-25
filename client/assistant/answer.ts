import type { Activity, Dashboard, Language, NavTarget } from '@shared/contracts';
import { describeAction, dayLong, fmtDate, fmtDay, fmtPair, fmtRange, makeT, placeLabel, plural, sessionTitle } from '../i18n';

export type Topic =
  | 'where' | 'selfStudy' | 'nextWorkshop' | 'todo' | 'december' | 'percent' | 'freeze' | 'coach' | 'blocked' | 'participated'
  | 'completed' | 'week' | 'friendsNow' | 'friends' | 'parents' | 'security' | 'onboarding';
export type Answer = { topic: Topic; language: Language; text: string; facts: string[]; action: { label: string; target: NavTarget } | null };

export const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е').replace(/[^a-zа-яәғқңөұүһі0-9\s]/gi, ' ').replace(/\s+/g, ' ').trim();
/** Язык вопроса: казахские буквы или частые казахские слова. Иначе язык интерфейса, если вопрос не на русском */
export const detect = (q: string, fallback: Language): Language => {
  const s = normalize(q);
  if (/[әғқңөұүһ]/.test(s) || /\b(кайда|кашан|канша|менин|келеси|неге|калай|достар|сабак|бугин|не тапсыр)/.test(` ${s}`.replace(/\s/g, ' '))) return 'kk';
  return /[а-я]/.test(s) ? 'ru' : fallback;
};

/** Правила сверху вниз: частный вопрос раньше общего. Основы слов, поэтому падеж и время не важны */
const RULES: [Topic, RegExp][] = [
  ['friendsNow', /(друз|дос(тар|ым)).*(сейчас|центре|тут|казир|қазір|орталық)|(кто|кім).*(в центре|сейчас|қазір|орталықта)/],
  ['blocked', /заблок|блокир|бұғат|бугат|три раза|3 раза|үш рет|3 рет|3 reject|три reject/],
  ['participated', /participat|партисип|участи(е|я)\b|что значит (статус|участ)|қатысу мәртебе|incomplete|withdrawn/],
  ['onboarding', /онбординг|до path|в path|до пас|path қа|path қашан|path/],
  ['where', /(мой|моя|мен|который|какой|қай).*(кабинет|комнат|бөлме|болме)/],
  ['selfStudy', /(где|куда).*(сидеть|сесть|самообуч|место)|самообуч|зона sl|\bsl\b|қайда отыр|кайда отыр|өздік|оздик/],
  ['december', /(пропус|прогул|не был|отсутств|қалдыр|калдыр|келме|босат).*(декабр|желтоқсан|желтоксан)|(декабр|желтоқсан|желтоксан).*(пропус|прогул|қалдыр|калдыр|келме|занят|сабақ)|сколько.*(пропус|прогул)|қанша.*(қалдыр|келме|босат)|канша.*(калдыр|келме)|пропус/],
  ['freeze', /freeze|фриз|замор|замороз|қатыр|катыр|риск|қауіп|кауип/],
  ['percent', /процент|посещаем|ниже 70|70|пайыз|қатысу|катысу|%/],
  ['parents', /родител|мам|пап|бабушк|ссылк|семь|ата ана|анам|әкем|акем|әже|сілтеме|силтеме|отбасы/],
  ['security', /парол|взлом|защит|подобрал|безопасн|аккаунт.*(чуж|украл)|құпиясөз|купиясоз|қорға|корга/],
  ['completed', /(сколько|какие).*(прошел|прошл|пройден|закончил|завершен).*|пройденн|завершенн|(қанша|канша|қай).*(аяқта|аякта|бітір|битир)|аяқталған/],
  ['nextWorkshop', /(когда|какой|где).*(следующ|воркшоп|январ)|следующ|(келесі|келеси).*|воркшопым.*(қашан|кашан)/],
  ['todo', /сдать|сдавать|не сдан|осталось|исправ|пререквизит|что делать|что дальше|доделат|тапсыр|түзет|тузет|не істе|не исте|пререквизит|не дают записат|жазыла алмай/],
  ['coach', /коуч|наставник|куратор|какие дни|в какие дни|қай күн|кай кун|пара\b|пару\b|жұбым/],
  ['week', /расписан|недел|график|кесте|апта|вторник|четверг|пятниц|понедельник|когда.*занят|сабақ.*қашан|сабак.*кашан/],
  ['friends', /друз|друг|заявк|достар|досым|өтініш|отиниш/],
  ['where', /куда|где|кабинет|комнат|этаж|пройти|дойти|идти|сегодня|қайда|кайда|қабат|бүгін|бугин|бөлме|болме|барам|бару/],
];
export const recognize = (q: string): Topic | null => {
  const s = normalize(q);
  return s.length < 2 ? null : RULES.find(([, re]) => re.test(s))?.[0] ?? null;
};

export const QUESTIONS: Record<Topic, [ru: string, kk: string]> = {
  where: ['Куда мне идти?', 'Маған қайда бару керек?'], selfStudy: ['Где сидеть на самообучении?', 'Өздік оқуда қайда отырамын?'],
  nextWorkshop: ['Когда мой следующий воркшоп?', 'Менің келесі воркшопым қашан?'], todo: ['Что осталось сдать?', 'Не тапсыруым керек?'],
  december: ['Сколько пропусков в декабре?', 'Желтоқсанда қанша сабақ қалдырдым?'], percent: ['Какая у меня посещаемость?', 'Қатысу пайызым қанша?'],
  freeze: ['Есть ли риск Freeze?', 'Freeze қаупі бар ма?'], coach: ['Кто мой коуч и какие у меня дни?', 'Коучым кім және сабақ күндерім қандай?'],
  blocked: ['Почему активность заблокирована?', 'Тапсырма неге бұғатталған?'], participated: ['Participated — это хорошо?', 'Participated деген жақсы ма?'],
  completed: ['Сколько воркшопов пройдено?', 'Қанша воркшоп аяқталды?'], week: ['Какое расписание на неделю?', 'Осы аптаның кестесі қандай?'],
  friendsNow: ['Кто из друзей сейчас в центре?', 'Достарымның қайсысы қазір орталықта?'], friends: ['Сколько у меня друзей?', 'Менің қанша досым бар?'],
  parents: ['Что увидят родители?', 'Ата-анам нені көреді?'], security: ['Как защитить аккаунт?', 'Аккаунтты қалай қорғаймын?'], onboarding: ['Сколько осталось до Path?', 'Path-қа дейін қанша қалды?'],
};

/** Подсказки под состояние ученика: сначала то, что болит */
export const suggest = (d: Dashboard): Topic[] => {
  const out: Topic[] = [];
  if (d.freeze.atRisk) out.push('freeze');
  if (d.activities.some((a) => a.state === 'blocked')) out.push('blocked');
  if (d.onboarding) out.push('onboarding');
  out.push('where', 'todo', 'nextWorkshop', 'december', 'percent', 'week', 'completed', 'parents');
  if (d.history.some((h) => h.status === 'Participated')) out.splice(4, 0, 'participated');
  return [...new Set(out)].slice(0, 6);
};

const last = (a: Activity) => a.attempts.at(-1)?.feedback ?? null;

export function answer(question: string, d: Dashboard, fallback: Language): Answer | null {
  const topic = recognize(question);
  return topic && answerTopic(topic, d, detect(question, fallback));
}

export function answerTopic(topic: Topic, d: Dashboard, lang: Language): Answer {
  const t = makeT(lang);
  const make = (text: string, facts: (string | false | null | undefined)[] = [], label?: string, target?: NavTarget): Answer =>
    ({ topic, language: lang, text, facts: facts.filter((f): f is string => !!f), action: label && target ? { label, target } : null });
  const s = d.nextSession, n = d.next, all = d.attendance.overall;
  const dec = d.attendance.months.find((m) => m.month === d.asOf.slice(0, 7))?.stats;
  switch (topic) {
    case 'where': {
      if (!s) return make(t('Ближайших занятий в данных нет.', 'Деректерде жақын сабақ жоқ.'));
      const day = s.date === d.asOf ? t('Сегодня', 'Бүгін') : fmtDay(s.date, lang);
      return make(`${day}, ${s.start}–${s.end}: ${placeLabel(s.room, s.floor, lang)}.`, [sessionTitle(s, lang) + (s.leader ? `, ${s.leader}` : ''), !s.confirmed && t('Занятие не подтверждено данными, уточни у коуча.', 'Сабақ деректермен расталмаған, коучтан нақтыла.')],
        s.room ? t('Показать на схеме', 'Сызбадан көрсету') : t('Открыть расписание', 'Кестені ашу'), s.room ? { screen: 'map', roomId: s.room } : { screen: 'schedule' });
    }
    case 'selfStudy': return make(t('На самообучении садись за любой свободный стол в зоне SL на 3 этаже.', 'Өздік оқуда 3-қабаттағы SL аймағында кез келген бос үстелге отыр.'), [t('Закреплённых мест нет.', 'Бекітілген орын жоқ.'), d.current && t(`У тебя сейчас идёт ${d.current.title}: воркшоп проходит в Workshop room ${d.current.room}.`, `Қазір сенде ${d.current.title} жүріп жатыр: воркшоп Workshop room ${d.current.room} ішінде өтеді.`)], t('Показать на схеме', 'Сызбадан көрсету'), { screen: 'map', roomId: 'SL' });
    case 'nextWorkshop': return n
      ? make(t(`${n.title}: первый урок ${fmtDate(n.firstSession, lang)}, в ${n.start}.`, `${n.title}: алғашқы сабақ ${fmtDate(n.firstSession, lang)}, ${n.start}.`), [`${fmtPair(n, lang)}, ${placeLabel(n.room, n.floor, lang)}`, t(`Обязательные активности: принято ${n.doneCount} из ${n.totalCount}.`, `Міндетті тапсырмалар: қабылданғаны ${n.doneCount}/${n.totalCount}.`)], t('Открыть путь', 'Жолды ашу'), { screen: 'path' })
      : make(t('Записи на следующий воркшоп пока нет.', 'Келесі воркшопқа әзірге жазылмағансың.'), [d.onboarding ? t('Ты на онбординге, воркшопы начнутся после выбора направлений.', 'Сен онбордингтесің, воркшоптар бағыт таңдағаннан кейін басталады.') : t(`Вариантов по твоим направлениям: ${d.options.length}. Записывает коуч ${d.learner.coach}.`, `Бағыттарың бойынша нұсқалар: ${d.options.length}. Коуч ${d.learner.coach} жазады.`)], t('Посмотреть варианты', 'Нұсқаларды қарау'), { screen: 'path' });
    case 'todo': {
      const w = n ?? d.current, open = w?.requirements.filter((r) => r.state !== 'done') ?? [];
      if (!w) { const a = describeAction(d.nextAction, lang); return make(t('Обязательных активностей сейчас нет: нет записи на воркшоп.', 'Қазір міндетті тапсырма жоқ: воркшопқа жазылмағансың.'), [a.title], a.cta, d.nextAction.target); }
      if (!open.length) return make(t(`Для ${w.title} всё сдано: ${w.doneCount} из ${w.totalCount}.`, `${w.title} үшін бәрі тапсырылды: ${w.doneCount}/${w.totalCount}.`), w.requirements.map((r) => r.title), t('Открыть путь', 'Жолды ашу'), { screen: 'path' });
      const state = (a: Activity) => ({ rework: t('нужно исправить', 'түзету керек'), pending: t('на проверке, сдавать снова не нужно', 'тексерілуде, қайта тапсырма'), blocked: t('заблокирована, поможет коуч', 'бұғатталған, коуч көмектеседі'), todo: t('попыток ещё нет', 'әрекет әлі жоқ'), done: '' })[a.state];
      return make(t(`Для ${w.title} осталось ${open.length} из ${w.totalCount}.`, `${w.title} үшін қалғаны: ${open.length}/${w.totalCount}.`), open.map((a) => `${a.title}: ${state(a)}`), t(`Открыть «${open[0]!.title}»`, `«${open[0]!.title}» ашу`), { screen: 'path', activityId: open[0]!.id });
    }
    case 'december': { const c = dec?.absent ?? 0; return make(c ? t(`В декабре ${c} ${plural(c, 'пропуск', 'пропуска', 'пропусков')}.`, `Желтоқсанда ${c} сабақ қалдырдың.`) : t('В декабре пропусков нет.', 'Желтоқсанда қалдырған сабақ жоқ.'),
      [c > 0 && `${t('Даты', 'Күндері')}: ${d.attendance.records.filter((r) => r.status === 'absent' && r.date.startsWith(d.asOf.slice(0, 7))).map((r) => fmtDate(r.date, lang)).join(', ')}`, !!dec?.excused && t(`Уважительных причин: ${dec.excused}, они пропуском не считаются.`, `Себепті: ${dec.excused}, олар қалдырған болып саналмайды.`)], t('Открыть декабрь', 'Желтоқсанды ашу'), { screen: 'attendance', focus: 'december' }); }
    case 'percent': return make(all.percent === null ? t('Нет данных, чтобы посчитать процент.', 'Пайызды есептейтін дерек жоқ.') : t(`Посещаемость ${all.percent}%: ${all.attended} из ${all.counted} занятий.`, `Қатысу ${all.percent}%: ${all.attended}/${all.counted} сабақ.`), [t('Опоздания засчитаны как посещения, уважительные причины исключены.', 'Кешігу қатысу болып саналды, себепті келмеу есепке кірмеді.'), t('На риск Freeze процент не влияет: важны последние 14 дней.', 'Пайыз Freeze қаупіне әсер етпейді: соңғы 14 күн маңызды.')], t('Открыть журнал', 'Журналды ашу'), { screen: 'attendance' });
    case 'freeze': { const f = d.freeze, span = fmtRange(f.window.from, f.window.to, lang);
      if (f.status === 'Freeze') return make(t('Аккаунт уже в статусе Freeze.', 'Аккаунт қазірдің өзінде Freeze күйінде.'), [t('Официальную причину и дату разморозки в данных не указывают.', 'Ресми себебі мен ашылу күні деректерде көрсетілмеген.'), t(`Спроси коуча: ${d.learner.coach}.`, `Коучтан сұра: ${d.learner.coach}.`)], t('Открыть журнал', 'Журналды ашу'), { screen: 'attendance', focus: 'risk' });
      if (f.atRisk) return make(t(`Да, риск есть: за ${span} посещений нет.`, `Иә, қауіп бар: ${span} аралығында бірде-бір рет келмедің.`), [s && t(`Снимет риск одно посещение. Ближайшее занятие ${fmtDay(s.date, lang)}, ${s.start}.`, `Бір рет келсең, қауіп жойылады. Жақын сабақ: ${fmtDay(s.date, lang)}, ${s.start}.`)], t('Показать пропуски', 'Келмеген күндерді көрсету'), { screen: 'attendance', focus: 'risk' });
      return make(t(`Риска нет: за ${span} посещений ${f.visitsInWindow}.`, `Қауіп жоқ: ${span} аралығында ${f.visitsInWindow} рет келдің.`), [f.safeUntil && t(`Если больше не приходить, риск появится после ${fmtDate(f.safeUntil, lang)}.`, `Бұдан әрі келмесең, қауіп ${fmtDate(f.safeUntil, lang)} күнінен кейін пайда болады.`)], t('Открыть Freeze', 'Freeze бөлімін ашу'), { screen: 'attendance', focus: 'risk' }); }
    case 'coach': return make(t(`Твой коуч: ${d.learner.coach}.`, `Коучың: ${d.learner.coach}.`), [t(`Занятия: ${d.learner.pair.days.map((x) => dayLong(x, lang)).join(' и ')}, ${d.learner.pair.start}–${d.learner.pair.end}.`, `Сабақтар: ${d.learner.pair.days.map((x) => dayLong(x, lang)).join(' және ')}, ${d.learner.pair.start}–${d.learner.pair.end}.`)], t('Открыть профиль', 'Профильді ашу'), { screen: 'profile' });
    case 'blocked': { const b = d.activities.find((a) => a.state === 'blocked');
      return b ? make(t(`«${b.title}» заблокирована: три Reject и ни одной принятой попытки.`, `«${b.title}» бұғатталған: үш рет Reject, қабылданған әрекет жоқ.`), [last(b) && t(`Последнее замечание: ${last(b)}`, `Соңғы ескерту: ${last(b)}`), t(`Открыть её поможет коуч ${d.learner.coach}.`, `Оны ашуға коуч ${d.learner.coach} көмектеседі.`)], t('Подготовить вопрос коучу', 'Коучқа сұрақ дайындау'), { screen: 'path', activityId: b.id })
        : make(t('Заблокированных активностей у тебя нет.', 'Сенде бұғатталған тапсырма жоқ.'), [t('Блокировка наступает после трёх Reject без принятой попытки.', 'Бұғаттау қабылданған әрекетсіз үш Reject-тен кейін болады.')], t('Открыть путь', 'Жолды ашу'), { screen: 'path' }); }
    case 'participated': { const p = d.history.filter((h) => h.status === 'Participated');
      return make(t('Participated — участие без зачёта: это не провал, но воркшоп не считается пройденным.', 'Participated — қатысқансың, бірақ воркшоп аяқталған болып саналмайды. Бұл сәтсіздік емес.'), [p.length ? t(`У тебя так отмечено: ${p.map((h) => h.title).join(', ')}.`, `Сенде осылай белгіленген: ${p.map((h) => h.title).join(', ')}.`) : t('У тебя таких воркшопов нет.', 'Сенде мұндай воркшоп жоқ.'), t('Пройденными считаются только воркшопы со статусом Complete.', 'Тек Complete мәртебелі воркшоптар аяқталған болып саналады.')], t('Открыть путь', 'Жолды ашу'), { screen: 'path' }); }
    case 'completed': { const c = d.history.filter((h) => h.status === 'Complete'); return make(c.length ? t(`Пройдено воркшопов: ${c.length}.`, `Аяқталған воркшоп: ${c.length}.`) : t('Пройденных воркшопов пока нет.', 'Әзірге аяқталған воркшоп жоқ.'), c.map((h) => h.title), t('Сделать карточку для школы', 'Мектепке карта жасау'), { screen: 'family' }); }
    case 'week': { const end = new Date(Date.parse(`${d.asOf}T00:00Z`) + 6 * 864e5).toISOString().slice(0, 10), l = d.sessions.filter((x) => x.date >= d.asOf && x.date <= end); return make(l.length ? t(`В ближайшие 7 дней ${l.length} ${plural(l.length, 'занятие', 'занятия', 'занятий')}.`, `Алдағы 7 күнде ${l.length} сабақ бар.`) : t('В ближайшие 7 дней занятий нет.', 'Алдағы 7 күнде сабақ жоқ.'), l.map((x) => `${fmtDay(x.date, lang)}, ${x.start}: ${sessionTitle(x, lang)}, ${placeLabel(x.room, x.floor, lang)}`), t('Открыть расписание', 'Кестені ашу'), { screen: 'schedule' }); }
    case 'friendsNow': return make(t('Кто сейчас в центре, мы не знаем: журнал заканчивается 21 декабря.', 'Қазір орталықта кім бар екенін білмейміз: журнал 21 желтоқсанда аяқталады.'), [t('Можно включить показ пары: увидите, с кем совпадает время занятий.', 'Сабақ уақытын көрсетуді қоссаң, кіммен уақытың сәйкес екенін көресің.')], t('Открыть друзей', 'Достарды ашу'), { screen: 'friends' });
    case 'friends': { const c = d.friends.length; return make(c ? t(`У тебя ${c} ${plural(c, 'друг', 'друга', 'друзей')}.`, `Сенің ${c} досың бар.`) : t('Принятых друзей пока нет.', 'Әзірге қабылданған дос жоқ.'), [d.requests.length > 0 && t(`Заявок без ответа: ${d.requests.length}. В счёт друзей они не входят.`, `Жауапсыз өтініштер: ${d.requests.length}. Олар достар санына кірмейді.`)], t('Открыть друзей', 'Достарды ашу'), { screen: 'friends' }); }
    case 'parents': return make(t('Родители видят только разделы, которые ты включишь в ссылке.', 'Ата-анаң сілтемеде өзің қосқан бөлімдерді ғана көреді.'), [t('Друзей, замечания и попытки не видит никто.', 'Достарды, ескертулер мен әрекеттерді ешкім көрмейді.'), t('Ссылку можно отозвать в любой момент.', 'Сілтемені кез келген сәтте жабуға болады.')], t('Настроить доступ', 'Рұқсатты баптау'), { screen: 'family' });
    case 'security': return make(t('Смени пароль и выйди на других устройствах.', 'Құпиясөзді ауыстырып, басқа құрылғылардан шық.'), [t('Смена пароля сразу закрывает все чужие входы.', 'Құпиясөзді ауыстыру барлық бөтен кіруді бірден жабады.'), t('Родителям давай ссылку, а не пароль.', 'Ата-анаңа құпиясөз емес, сілтеме бер.')], t('Открыть защиту', 'Қорғау бөлімін ашу'), { screen: 'profile' });
    case 'onboarding': return d.onboarding
      ? make(t(`Ты на онбординге: попробовано ${d.onboarding.triedSkills.length} из ${d.onboarding.total} направлений.`, `Сен онбордингтесің: байқап көрген бағыттар ${d.onboarding.triedSkills.length}/${d.onboarding.total}.`), [t('Точного числа до перехода в Path в правилах нет.', 'Path-қа өтетін нақты сан ережеде жоқ.'), t(`Когда переходить, решает коуч ${d.learner.coach}.`, `Қашан өтетініңді коуч ${d.learner.coach} шешеді.`)], t('Открыть направления', 'Бағыттарды ашу'), { screen: 'path' })
      : make(t('Онбординг у тебя уже позади.', 'Онбордингтен өтіп қойғансың.'), [t(`Твои направления: ${d.learner.skills.map((x) => x.ru).join(', ')}.`, `Бағыттарың: ${d.learner.skills.map((x) => x.kk).join(', ')}.`)], t('Открыть путь', 'Жолды ашу'), { screen: 'path' });
  }
}
