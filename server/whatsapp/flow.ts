import { randomToken, sha256 } from '../security';
import type { StoredShare } from '../store';
import { contactId, seal, type Cloud, type Lang } from './cloud';

type Settings = { lang: Lang; day: number; hour: number };
type Scope = Settings & {
  share: string;
  revision: string;
  until: number;
  mode: 'demo' | 'live';
};
type Invite = Scope & { hash: string; deadline: number };
export type Subscription = Scope & {
  ids: string[];
  sealed: string;
  consentAt: number;
  lastWeek?: string;
};
export type Channel = {
  pending: Invite[];
  active: Subscription[];
  events: { hash: string; until: number }[];
};
export function blank(): Channel {
  return { pending: [], active: [], events: [] };
}
export const canUse = (s: StoredShare) => s.sections.progress || s.sections.attendance;
export function prune(db: Channel, shares: StoredShare[], now: number, active: (s: StoredShare) => boolean) {
  const map = new Map(shares.map((s) => [s.id, s]));
  const valid = (x: Scope) => {
    const s = map.get(x.share);
    return !!s && s.tokenHash === x.revision && x.until > now && active(s) && canUse(s);
  };
  db.pending = db.pending.filter((x) => x.deadline > now && valid(x));
  db.active = db.active.filter(valid);
  db.events = db.events.filter((x) => x.until > now);
}

export function settings(b: Record<string, unknown>): Settings | null {
  const { day, hour, lang } = b;
  if (
    b.consent !== true ||
    (lang !== 'ru' && lang !== 'kk') ||
    typeof day !== 'number' ||
    !Number.isInteger(day) ||
    day < 0 ||
    day > 6 ||
    (hour !== 9 && hour !== 18 && hour !== 20)
  )
    return null;
  return { day, hour, lang };
}
export function cancel(db: Channel, share: string, mode: Scope['mode']) {
  db.active = db.active.filter((x) => x.share !== share || x.mode !== mode);
  db.pending = db.pending.filter((x) => x.share !== share || x.mode !== mode);
}
export function issue(db: Channel, s: StoredShare, input: Settings, now: number, mode: Scope['mode']) {
  const token = randomToken(24);
  const deadline = Math.min(now + 300_000, s.expiresAt);
  db.pending = db.pending.filter((x) => x.share !== s.id || x.mode !== mode);
  db.pending.push({
    ...input,
    hash: sha256(token),
    share: s.id,
    revision: s.tokenHash,
    mode,
    until: s.expiresAt,
    deadline,
  });
  return { token, deadline };
}
export function optIn(token: string, lang: Lang) {
  return (
    'QADAM ' +
    token +
    ' ' +
    (lang === 'ru'
      ? 'Согласен получать еженедельные напоминания Qadam в WhatsApp.'
      : 'WhatsApp арқылы Qadam-нан апта сайын еске салу хабарламасын алуға келісемін.')
  );
}
const matchContact = (s: Subscription, ids: string[]) => s.ids.some((x) => ids.includes(x));
export function enroll(db: Channel, text: string, to: string, aliases: string[], now: number, cfg: Cloud | null) {
  const token = /^QADAM ([A-Za-z0-9_-]{32}) /.exec(text)?.[1];
  if (!token) return;
  const mode = cfg ? 'live' : 'demo';
  const i = db.pending.findIndex(
    (x) =>
      x.mode === mode &&
      x.hash === sha256(token) &&
      x.deadline > now &&
      x.until > now &&
      optIn(token, x.lang) === text,
  );
  if (i < 0) return;
  const [{ hash: _hash, deadline: _deadline, ...scope }] = db.pending.splice(i, 1);
  if (db.active.some((x) => x.share === scope.share && x.mode === mode)) return;
  const ids = aliases.map((a) => (cfg ? contactId(a, cfg) : sha256(a)));
  const sub: Subscription = { ...scope, consentAt: now, ids, sealed: cfg ? seal(to, cfg, scope.share) : '' };
  db.active.push(sub);
  return sub;
}
export const commandOf = (raw: string) => {
  const q = raw
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, '')
    .replaceAll('ё', 'е');
  if (['стоп', 'stop', 'тоқтату', 'тоқта', 'отписаться', 'отмена', 'unsubscribe'].includes(q)) return 'stop';
  if (['вопрос недели', 'вопрос', 'апта сұрағы', 'сұрақ', 'question'].includes(q)) return 'question';
  if (['сводка', 'апта', 'қорытынды', 'summary'].includes(q)) return 'summary';
  if (['сменить ребенка', 'баланы ауыстыру', 'switch'].includes(q)) return 'switch';
  return 'help';
};
export type Command = ReturnType<typeof commandOf> | 'joined' | 'weekly';
// Neutral conversation starters rotate by calendar week. No student profile is read here.
const starters: [string, string][] = [
  [
    'Что у тебя теперь получается, хотя неделю назад казалось сложным?',
    'Бір апта бұрын қиын көрінген қандай істі қазір жасай аласың?',
  ],
  [
    'Покажешь маленькую деталь своего проекта, которой гордишься?',
    'Жобаңның өзің мақтан тұтатын бір бөлігін көрсетесің бе?',
  ],
  [
    'Какую идею ты хотел бы попробовать, если бы можно было ошибаться сколько угодно?',
    'Қалағаныңша қателесуге мүмкіндік болса, қандай идеяны сынап көрер едің?',
  ],
  [
    'Чему из того, что ты попробовал в TUMO, ты мог бы научить меня за пять минут?',
    'TUMO-да үйренгеніңнің қайсысын маған бес минутта үйрете аласың?',
  ],
  [
    'Хочешь, я помогу тебе чем-то на этой неделе или просто послушаю?',
    'Осы аптада саған көмектесейін бе, әлде жай ғана тыңдайын ба?',
  ],
  [
    'Если бы у твоего проекта был зритель, кому бы ты показал его первым и почему?',
    'Жобаңды алдымен кімге көрсетер едің? Неге?',
  ],
];
export function wording(lang: Lang, command: Command, now: number) {
  const messages: Record<Command, [string, string]> = {
    question: starters[Math.floor(Date.parse(localSlot(now).week) / 604800000) % starters.length],
    joined: [
      'Напоминание подключено. Напишите «Вопрос недели», чтобы начать разговор с ребёнком, или «Сводка», чтобы открыть кабинет. «Стоп» отключит все напоминания Qadam в чате.',
      'Еске салу қосылды. Баламен әңгіме бастау үшін «Апта сұрағы», кабинетке кіру үшін «Қорытынды» деп жазыңыз. «Тоқта» осы чаттағы Qadam хабарламаларын өшіреді.',
    ],
    weekly: [
      'Пора посмотреть сводку за неделю. Для просмотра откройте семейный кабинет Qadam.',
      'Апталық қорытындыны көретін уақыт келді. Qadam отбасы кабинетін ашыңыз.',
    ],
    summary: [
      'Откройте сводку в семейном кабинете. Если вход истёк, используйте исходную ссылку от ребёнка.',
      'Қорытындыны отбасы кабинетінен ашыңыз. Сеанс аяқталса, балаңыз жіберген бастапқы сілтемені пайдаланыңыз.',
    ],
    switch: [
      'Откройте семейный кабинет и выберите ребёнка вверху страницы. Для добавления нужна его отдельная ссылка.',
      'Отбасы кабинетінің жоғарғы жағынан баланы таңдаңыз. Тағы бір баланы қосу үшін оның жеке сілтемесі қажет.',
    ],
    stop: ['Все напоминания Qadam в этом чате отключены.', 'Осы чаттағы Qadam еске салулары өшірілді.'],
    help: [
      'Команды — «Вопрос недели», «Сводка», «Сменить ребёнка», «Стоп».',
      'Пәрмендер — «Апта сұрағы», «Қорытынды», «Баланы ауыстыру», «Тоқта».',
    ],
  };
  return messages[command][lang === 'ru' ? 0 : 1];
}
export function handleText(db: Channel, raw: string, to: string, aliases: string[], now: number, cfg: Cloud) {
  const ids = aliases.map((a) => contactId(a, cfg));
  const enrolled = enroll(db, raw, to, aliases, now, cfg);
  const sub = enrolled ?? db.active.find((x) => x.mode === 'live' && matchContact(x, ids));
  if (!sub) return null;
  const command = enrolled ? 'joined' : commandOf(raw);
  if (command === 'stop') db.active = db.active.filter((x) => x.mode !== 'live' || !matchContact(x, ids));
  const url = command === 'summary' || command === 'switch' ? '\n' + cfg.origin + '/family' : '';
  return (
    wording(sub.lang, command, now) +
    url +
    (command === 'stop' ? '' : '\n' + (sub.lang === 'ru' ? 'Помощь' : 'Көмек') + ' · ' + cfg.help)
  );
}

// Real clock for notifications, not the case's fixed 22 December.
const calendar = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Almaty',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  hourCycle: 'h23',
});
export function localSlot(now: number) {
  const parts = Object.fromEntries(calendar.formatToParts(now).map((p) => [p.type, p.value]));
  const d = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return { day, hour: Number(parts.hour), week: d.toISOString().slice(0, 10) };
}
export function claimDue(db: Channel, now: number) {
  const t = localSlot(now);
  const jobs: Subscription[] = [];
  for (const sub of db.active) {
    if (
      sub.mode !== 'live' ||
      sub.day !== t.day ||
      sub.hour !== t.hour ||
      sub.until <= now ||
      sub.lastWeek === t.week
    )
      continue;
    sub.lastWeek = t.week;
    // A single neutral reminder suffices for several children in the same time slot.
    if (!jobs.some((other) => matchContact(other, sub.ids))) jobs.push(sub);
  }
  return jobs;
}
