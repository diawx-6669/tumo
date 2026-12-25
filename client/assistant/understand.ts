/* Распознавание вопроса: язык, тема, направление, месяц. Обычные правила по основам слов, без сети и без моделей */
import type { Language, SkillId } from '@shared/contracts';

export type Intent =
  | 'now' | 'room' | 'self-learning' | 'next-workshop' | 'requirements' | 'absences' | 'percent' | 'freeze' | 'coach' | 'blocked'
  | 'participated' | 'completed' | 'schedule' | 'friends' | 'friends-now' | 'parents' | 'protect' | 'path' | 'chat' | 'step';

const FOLD: Record<string, string> = { ё: 'е', ә: 'а', ғ: 'г', қ: 'к', ң: 'н', ө: 'о', ұ: 'у', ү: 'у', һ: 'х', і: 'и' };
/** Казахский часто набирают без особых букв, поэтому сравниваем в упрощённом виде: «қашан» и «кашан» одинаковы */
export const fold = (s: string) => s.toLowerCase().replace(/[ёәғқңөұүһі]/g, (c) => FOLD[c]!).replace(/[^a-zа-я0-9]+/g, ' ').trim();

const KK_LETTERS = /[әғқңөұүһі]/i;
const KK_WORDS = new Set(('кашан кайда кай менин мени маган менде канша калай неге кандай сабак сабакка сабагым сабактар керек дейин келеси осы апта аптада калдырдым келмедим досым достарым '
  + 'достар пайыз пайызым катысу катысуым купиясоз купиясозим купиясозимди тапсыру тапсырма тапсырмалар тапсыруым бугин казир барамын баруым желтоксан желтоксанда караша карашада кантар кесте кестем коучым воркшопым кабинетим уйрену аяктадым истейин истеймин деген енди').split(' '));
/** Язык вопроса важнее языка интерфейса. Одно слово латиницей («Freeze?») языка не выдаёт */
export function languageOf(question: string, fallback: Language): Language {
  if (KK_LETTERS.test(question)) return 'kk';
  const words = fold(question).split(' ');
  if (words.some((w) => KK_WORDS.has(w))) return 'kk';
  return /[а-яё]{2}/i.test(question) ? 'ru' : fallback;
}

/** Расстояние правки с перестановкой соседних букв, нужен только ответ «не больше одной ошибки» */
export function nearly(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
/** Основа совпадает с началом слова. От шести букв прощаем одну опечатку. «дос$» — слово целиком */
const matches = (word: string, stem: string): boolean => {
  if (stem.endsWith('$')) return word === stem.slice(0, -1);
  if (word.startsWith(stem)) return true;
  return stem.length >= 6 && [0, -1, 1].some((n) => nearly(word.slice(0, stem.length + n), stem));
};

const S = {
  where: 'где$ куда$ кайда найти пройти дойти место$ жер',
  when: 'когда во_сколько кашан скоро',
  howMany: 'сколько скока$ канша неше число$ счет$',
  room: 'кабинет аудитор комнат room$ каб$ болме этаж кабат',
  workshop: 'воркшоп воркшеп ворк$ workshop воркш',
  next: 'следующ след$ дальше келеси будущ январ кантар',
  now: 'сейчас щас$ сегодня ближайш казир бугин',
  go: 'в_центр идти$ пойти$ иду$ бару баруым барам приходить$',
  sl: 'самообуч самоподгот self$ sl$ оздик сидеть$ садит отыр',
  absence: 'пропус пропущ прогул калдырд калдырг калдырм калдырып не_был не_ходил не_приходил не_пришел не_пришла келмед келмег босат отсутств',
  attendance: 'посещаем процент пайыз катысу посещен совпада',
  freeze: 'freeze$ фриз замороз замораж разморо заморо риск каупи катып$ токтат frozen$ freez$',
  coach: 'коуч coach$ куратор наставник',
  who: 'кто$ ким$ как$ какой$',
  days: 'дни$ дням дней$ кундер кундери пара$ пару$ пары$',
  blocked: 'заблокир разблокир блокиров заблочи бугат reject реджект реджэкт блок$',
  part: 'participated$ партисип участие$ участник participat',
  finished: 'прошел$ прошла$ пройден прошл пройти$ закончил заверш complete$ аякта битир отти$ оттим$',
  submit: 'сдать$ сдава сдал сдан пререкв задани активност тапсыр требован записаться$ исправ не_принят додел',
  schedule: 'расписан кесте график недел суббот среду$ дуйсенб сейсенб сарсенб бейсенб жума$ жумада$ сенби апта вторник четверг понедельн пятниц',
  friend: 'дружи друг$ друга$ друзь друзе друзья$ другу$ дос$ досым достар дост$ заявк отиним',
  presence: 'сейчас центр онлайн казир орталык там$',
  parent: 'родител бабушк мама$ маме$ мамы$ папа$ папе$ отец$ мать$ анам акем ата$ сводк',
  see: 'вид увид показ коре корин коред знают$ узна',
  protect: 'парол зашел$ чужой$ чужие$ взлом взлома защит купиясоз корга подобра украл бузы',
  path: 'path$ онбординг',
  left: 'остал сколько канша дейин долго когда перейд перех отем кашан',
  chat: 'чат$ чате$ чатта незнаком пишут$ бейтаныс жазып',
  do: 'делать$ начать$ истей истеу бастай',
  hide: 'скрыть$ спрят жасыр',
  booking: 'запись$ записи$ записан жазыл',
  lack: 'хватает нехват недоста жетпе жетисп',
  lesson: 'заняти занима урок сабак сабаг',
  what: 'что$ не$ нени$ какие$ кандай',
} as const;
type Word = keyof typeof S;
const STEMS = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v.split(' ').map((s) => (s.includes('_') ? s : s.endsWith('$') ? `${fold(s)}$` : fold(s)))])) as Record<Word, string[]>;

/** Чем больше очков, тем конкретнее правило. Побеждает самое конкретное, при равенстве — первое */
const RULES: [Intent, number, Word[]][] = [
  ['chat', 9, ['chat']],
  ['friends-now', 8, ['friend', 'presence']],
  ['protect', 8, ['protect']],
  ['path', 8, ['path', 'left']],
  ['participated', 8, ['part']],
  ['freeze', 7, ['freeze']],
  ['blocked', 7, ['blocked']],
  ['self-learning', 7, ['sl', 'where']],
  ['absences', 7, ['absence']],
  ['friends', 7.5, ['friend']],
  ['parents', 7.8, ['parent']],
  ['path', 6, ['path']],
  ['room', 6, ['room']],
  ['room', 6, ['workshop', 'where']],
  ['next-workshop', 6, ['workshop', 'next', 'when']],
  ['completed', 6, ['workshop', 'finished']],
  ['requirements', 6.5, ['lack']],
  ['requirements', 5, ['submit']],
  ['completed', 5, ['howMany', 'finished']],
  ['completed', 4, ['workshop', 'howMany']],
  ['next-workshop', 4, ['workshop', 'next']],
  ['next-workshop', 4, ['workshop', 'when']],
  ['schedule', 5, ['schedule']],
  ['percent', 5, ['attendance']],
  ['now', 5, ['where', 'go']],
  ['now', 4, ['where', 'now']],
  ['now', 4, ['now', 'when']],
  ['friends', 4, ['hide']],
  ['coach', 4, ['coach']],
  ['coach', 3, ['days']],
  ['step', 3, ['what', 'do']],
  ['step', 3, ['next', 'what']],
  ['self-learning', 2, ['sl']],
  ['step', 2, ['do']],
  ['now', 2, ['go']],
  ['now', 3.5, ['where', 'lesson']],
  ['now', 3.5, ['when', 'lesson']],
  ['next-workshop', 3.5, ['booking']],
];

export function intentOf(question: string): Intent | null {
  const single = fold(question).split(' ').filter(Boolean);
  // соседние слова тоже ищем парой: «не был», «не ходил»
  const words = [...single, ...single.slice(1).map((w, i) => `${single[i]}_${w}`)];
  const has = (w: Word) => STEMS[w].some((stem) => words.some((x) => matches(x, stem)));
  let best: Intent | null = null, top = 0;
  for (const [intent, score, need] of RULES) if (score > top && need.every(has)) { best = intent; top = score; }
  return best;
}

const SKILL_STEMS: [SkillId, string][] = [
  ['genai', 'генератив genai$ ии$ жи$ generative$'], ['prog', 'программир багдарлам programming$'], ['game', 'игр game$ ойын'], ['robo', 'робот robot'],
  ['film', 'кино film видео$'], ['anim', 'анимац animat'], ['3d', '3d$ 3д$ моделир модельде'], ['music', 'музык music$'],
  ['motion', 'моушн motion$'], ['web', 'веб web$ сайт'], ['design', 'графич графика graphic$'],
];
export const skillIn = (question: string): SkillId | null => {
  const words = fold(question).split(' ');
  return SKILL_STEMS.find(([, stems]) => stems.split(' ').some((s) => words.some((w) => matches(w, s))))?.[0] ?? null;
};

const MONTH_STEMS = ['январ кантар', 'феврал акпан', 'март$ марте$ наурыз', 'апрел сауир', 'мая$ мае$ май$ мамыр', 'июн маусым', 'июл шилде', 'август тамыз', 'сентябр кыркуйек', 'октябр казан$ казанда$', 'ноябр караша', 'декабр желтоксан'];
/** Номер месяца «01»…«12» или null */
export const monthIn = (question: string): string | null => {
  const words = fold(question).split(' ');
  const i = MONTH_STEMS.findIndex((stems) => stems.split(' ').some((s) => words.some((w) => matches(w, s))));
  return i < 0 ? null : String(i + 1).padStart(2, '0');
};
export const asksNext = (question: string) => { const words = fold(question).split(' '); return STEMS.next.some((s) => words.some((w) => matches(w, s))); };
