/* Данные для «Моей истории». Два входа: полный кабинет ученика и ParentSummary родителя.
   Если раздел родителю не открыт, его здесь просто нет, поэтому показать лишнее неоткуда. */
import type { AttendanceStatus, Dashboard, IsoDate, ParentSummary, Skill, SkillId } from '@shared/contracts';
import { skillOfTitle } from './look';

export type StoryWorkshop = {
  title: string; skill: SkillId | null; state: 'complete' | 'current' | 'next';
  cycle: string | null; endDate: IsoDate | null; firstSession: IsoDate | null;
  /** только у следующего воркшопа */
  requirements: { title: string; done: boolean }[];
};
export type StoryAward = { title: string; skill: SkillId | null; date: IsoDate | null; week: IsoDate };
export type BestWeek = { from: IsoDate; to: IsoDate; titles: string[]; /** дни недели 0–6 с Award; null, если известна только неделя */ days: number[] | null; tie: boolean };
export type Story = {
  voice: 'me' | 'parent';
  name: string; firstName: string; asOf: IsoDate;
  /** первый день в TUMO. Родителю сервер его не отдаёт */
  since: IsoDate | null;
  skills: Skill[];
  onboarding: { tried: number; total: number; triedSkills: Skill[]; allSkills: Skill[] } | null;
  completedCount: number;
  /** в порядке обучения: пройденные, текущий, следующий */
  workshops: StoryWorkshop[];
  /** в порядке получения */
  awards: StoryAward[];
  /** null: за всё время. Дата: сводка знает награды только с этого дня */
  awardsSince: IsoDate | null;
  bestWeek: BestWeek | null;
  /** сколько вариантов воркшопа можно обсудить с коучем; null, если неизвестно */
  options: number | null;
};

const DAY = 86_400_000;
export const addDays = (d: IsoDate, n: number): IsoDate => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
export const weekdayIndex = (d: IsoDate) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
export const mondayOf = (d: IsoDate) => addDays(d, -weekdayIndex(d));

/** Одна награда ещё не «самая результативная неделя»: сравнивать не с чем */
export function bestWeekOf(awards: StoryAward[]): BestWeek | null {
  const weeks = new Map<IsoDate, StoryAward[]>();
  for (const a of awards) weeks.set(a.week, [...(weeks.get(a.week) ?? []), a]);
  const ranked = [...weeks].sort((a, b) => b[1].length - a[1].length || b[0].localeCompare(a[0]));
  const top = ranked[0];
  if (!top || top[1].length < 2) return null;
  const dates = top[1].map((a) => a.date);
  return {
    from: top[0], to: addDays(top[0], 6), titles: top[1].map((a) => a.title), tie: ranked[1]?.[1].length === top[1].length,
    days: dates.every((d) => d !== null) ? [...new Set(dates.map((d) => weekdayIndex(d!)))].sort() : null,
  };
}

export function storyOf(d: Dashboard): Story {
  const awards: StoryAward[] = d.activities.filter((a) => a.awardedOn !== null)
    .map((a) => ({ title: a.title, skill: a.skill.id, date: a.awardedOn!, week: mondayOf(a.awardedOn!) })).sort((a, b) => a.date!.localeCompare(b.date!));
  const unique = (list: Skill[]) => [...new Map(list.map((s) => [s.id, s])).values()];
  const done = d.history.filter((h) => h.status === 'Complete').sort((a, b) => a.endDate.localeCompare(b.endDate));
  return {
    voice: 'me', name: `${d.learner.firstName} ${d.learner.lastName}`, firstName: d.learner.firstName, asOf: d.asOf, since: d.learner.joinedDate, skills: d.learner.skills,
    onboarding: d.onboarding && { tried: d.onboarding.triedSkills.length, total: d.onboarding.total, triedSkills: d.onboarding.triedSkills, allSkills: unique([...d.onboarding.triedSkills, ...d.activities.map((a) => a.skill)]) },
    completedCount: d.completedCount,
    workshops: [
      ...done.map((h): StoryWorkshop => ({ title: h.title, skill: h.skill.id, state: 'complete', cycle: h.cycle, endDate: h.endDate, firstSession: h.firstSession, requirements: [] })),
      ...([['current', d.current], ['next', d.next]] as const).flatMap(([state, w]) => (w ? [{ title: w.title, skill: w.skill.id, state, cycle: w.cycle, endDate: w.endDate, firstSession: w.firstSession, requirements: w.requirements.map((r) => ({ title: r.title, done: r.state === 'done' })) }] : [])),
    ],
    awards, awardsSince: null, bestWeek: bestWeekOf(awards), options: d.options.length,
  };
}

/** Без раздела «Успехи» истории нет: null, а не пустые нули */
export function storyOfSummary(s: ParentSummary): Story | null {
  const p = s.progress;
  if (!p) return null;
  const weeks = s.weeks.filter((w) => w.awards).sort((a, b) => a.from.localeCompare(b.from));
  const awards = weeks.flatMap((w) => w.awards!.map((title): StoryAward => ({ title, skill: null, date: null, week: w.from })));
  return {
    voice: 'parent', name: s.childName, firstName: s.childName.split(' ')[0]!, asOf: s.asOf, since: null, skills: p.skills,
    onboarding: p.onboarding && { tried: p.onboarding.tried, total: p.onboarding.total, triedSkills: [], allSkills: [] },
    completedCount: p.completedCount,
    workshops: [
      ...p.completed.map((c): StoryWorkshop => ({ title: c.title, skill: skillOfTitle(c.title), state: 'complete', cycle: c.cycle, endDate: null, firstSession: null, requirements: [] })),
      ...(p.current ? [{ title: p.current.title, skill: skillOfTitle(p.current.title), state: 'current' as const, cycle: null, endDate: p.current.endDate, firstSession: null, requirements: [] }] : []),
      ...(p.next ? [{ title: p.next.title, skill: skillOfTitle(p.next.title), state: 'next' as const, cycle: null, endDate: null, firstSession: p.next.firstSession, requirements: p.next.requirements.map((r) => ({ title: r.title, done: r.done })) }] : []),
    ],
    awards, awardsSince: weeks[0]?.from ?? null, bestWeek: bestWeekOf(awards), options: null,
  };
}
export const readiness = (w: StoryWorkshop | undefined) => (w && w.requirements.length ? { done: w.requirements.filter((r) => r.done).length, total: w.requirements.length } : null);

/* ───────── «Что, если?» ───────── */
export type SimGoal = { title: string; kind: 'next' | 'current' | 'option'; requirements: { title: string; done: boolean; blocked: boolean }[] };
export type SimSource = { voice: 'me' | 'parent'; attendance: { attended: number; counted: number } | null; frozen: boolean; goals: SimGoal[] };
export type Scenario = { attend: number; skip: number; accepted: string[] };
export const LIMITS = { attend: 10, skip: 5 } as const;
export const NOTHING: Scenario = { attend: 0, skip: 0, accepted: [] };

export function simOf(d: Dashboard): SimSource {
  const goals: SimGoal[] = ([['next', d.next], ['current', d.current]] as const).flatMap(([kind, w]) => (w && w.requirements.length ? [{ title: w.title, kind, requirements: w.requirements.map((r) => ({ title: r.title, done: r.state === 'done', blocked: r.state === 'blocked' })) }] : []));
  if (!d.next) for (const o of d.options.slice(0, 3)) {
    const missing = new Map(o.missing.map((m) => [m.id, m]));
    const requirements = d.activities.filter((a) => a.skill.id === o.skill.id && a.requiredForLevel === o.level).map((a) => ({ title: a.title, done: !missing.has(a.id), blocked: a.state === 'blocked' }));
    // показываем вариант, только если список обязательных активностей восстановлен полностью
    if (requirements.length === o.totalCount && requirements.length > 0) goals.push({ title: o.title, kind: 'option', requirements });
  }
  // уже готовый воркшоп в симуляторе не нужен, если есть что доделать в другом
  const unfinished = goals.filter((g) => g.requirements.some((r) => !r.done)), shown = unfinished.length ? unfinished : goals.slice(0, 1);
  return { voice: 'me', attendance: { attended: d.attendance.overall.attended, counted: d.attendance.overall.counted }, frozen: d.learner.status === 'Freeze', goals: shown };
}
export function simOfSummary(s: ParentSummary): SimSource {
  const n = s.progress?.next;
  return {
    voice: 'parent', attendance: s.attendance ? { attended: s.attendance.overall.attended, counted: s.attendance.overall.counted } : null, frozen: s.attendance?.status === 'Freeze',
    goals: n?.requirements.length ? [{ title: n.title, kind: 'next', requirements: n.requirements.map((r) => ({ ...r, blocked: false })) }] : [],
  };
}
export const canSimulate = (s: SimSource) => s.attendance !== null || s.goals.some((g) => g.requirements.some((r) => !r.done));

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, Math.trunc(n) || 0));
/** (present + late) / (present + late + absent) × 100. Excused сюда не приходит совсем */
export function simulateAttendance(now: { attended: number; counted: number }, s: Pick<Scenario, 'attend' | 'skip'>) {
  const attend = clamp(s.attend, LIMITS.attend), skip = clamp(s.skip, LIMITS.skip);
  const attended = now.attended + attend, counted = now.counted + attend + skip;
  return { attended, counted, percent: counted ? Math.round((attended / counted) * 100) : null };
}
export function simulateGoal(g: SimGoal, accepted: string[]) {
  const list = g.requirements.map((r) => ({ ...r, added: !r.done && accepted.includes(r.title) }));
  return { list, before: list.filter((r) => r.done).length, after: list.filter((r) => r.done || r.added).length, total: list.length, left: list.filter((r) => !r.done && !r.added).map((r) => r.title) };
}

/* ───────── Машина времени ───────── */
export type Moment = {
  date: IsoDate; planned: boolean; title: string; skill: SkillId | null;
  /** точность даты: у родителя награды известны с точностью до недели, пройденные воркшопы до месяца */
  precision: 'day' | 'week' | 'month';
} & ({ kind: 'joined' | 'award' | 'start' | 'complete' | 'end' | 'participated' } | { kind: 'visit'; status: AttendanceStatus } | { kind: 'visits'; attended: number; counted: number } | { kind: 'lesson'; confirmed: boolean; time: string });
export type Span = { title: string; skill: SkillId | null; from: IsoDate; to: IsoDate; planned: boolean };
export type Timeline = { voice: 'me' | 'parent'; from: IsoDate; to: IsoDate; asOf: IsoDate; journalFrom: IsoDate | null; awardsSince: IsoDate | null; has: { progress: boolean; attendance: boolean }; moments: Moment[]; spans: Span[] };
export type Snapshot = { planned: boolean; accepted: number | null; completed: number | null; attendance: { attended: number; counted: number; percent: number | null } | null; running: Span[]; recent: Moment[]; ahead: Moment[] };

const byDate = (a: { date: IsoDate }, b: { date: IsoDate }) => a.date.localeCompare(b.date);
export function timelineOf(d: Dashboard): Timeline {
  const m: Moment[] = [{ kind: 'joined', date: d.learner.joinedDate, planned: false, title: '', skill: null, precision: 'day' }];
  const spans: Span[] = [];
  for (const a of d.activities) if (a.awardedOn) m.push({ kind: 'award', date: a.awardedOn, planned: false, title: a.title, skill: a.skill.id, precision: 'day' });
  for (const r of d.attendance.records) m.push({ kind: 'visit', status: r.status, date: r.date, planned: false, title: r.workshopTitle ?? '', skill: null, precision: 'day' });
  for (const h of d.history) {
    const at = { title: h.title, skill: h.skill.id, precision: 'day' as const };
    // у прерванных воркшопов дата ухода неизвестна, поэтому их период не рисуем
    if (h.status === 'Withdrawn' || h.status === 'Incomplete') continue;
    m.push({ ...at, kind: 'start', date: h.firstSession, planned: h.firstSession >= d.asOf });
    m.push({ ...at, kind: h.status === 'Complete' ? 'complete' : h.status === 'Participated' ? 'participated' : 'end', date: h.endDate, planned: h.endDate >= d.asOf });
    spans.push({ title: h.title, skill: h.skill.id, from: h.firstSession, to: h.endDate, planned: h.status === 'Subscribed' });
  }
  for (const s of d.sessions) if (s.date >= d.asOf) m.push({ kind: 'lesson', date: s.date, planned: true, title: s.title ?? '', skill: null, precision: 'day', confirmed: s.confirmed, time: s.start });
  m.sort(byDate);
  const journal = d.attendance.records[0]?.date ?? null;
  return { voice: 'me', from: m[0]!.date, to: m.at(-1)!.date > d.asOf ? m.at(-1)!.date : d.asOf, asOf: d.asOf, journalFrom: journal, awardsSince: null, has: { progress: true, attendance: true }, moments: m, spans };
}
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export function timelineOfSummary(s: ParentSummary): Timeline | null {
  const p = s.progress, a = s.attendance;
  const weeks = [...s.weeks].sort((x, y) => x.from.localeCompare(y.from));
  if (!weeks.length || (!p && !a)) return null;
  const from = weeks[0]!.from, m: Moment[] = [], spans: Span[] = [];
  for (const w of weeks) {
    // неделя попадает в счёт, когда закончилась. Текущая учитывается только с сегодняшнего дня
    const date = w.to < s.asOf ? w.to : s.asOf;
    if (p) for (const title of w.awards ?? []) m.push({ kind: 'award', date, planned: false, title, skill: null, precision: 'week' });
    if (a && w.visits?.counted) m.push({ kind: 'visits', date, planned: false, title: '', skill: null, precision: 'week', ...w.visits });
  }
  if (p) {
    for (const c of p.completed) {
      const month = MONTHS.indexOf(c.cycle) + 1, year = Number(s.asOf.slice(0, 4)) - (month > Number(s.asOf.slice(5, 7)) ? 1 : 0);
      if (!month) continue;
      const date = addDays(`${month === 12 ? year + 1 : year}-${String((month % 12) + 1).padStart(2, '0')}-01`, -1);
      if (date >= from && date < s.asOf) m.push({ kind: 'complete', date, planned: false, title: c.title, skill: skillOfTitle(c.title), precision: 'month' });
    }
    if (p.current) m.push({ kind: 'end', date: p.current.endDate, planned: p.current.endDate >= s.asOf, title: p.current.title, skill: skillOfTitle(p.current.title), precision: 'day' });
    if (p.next) m.push({ kind: 'start', date: p.next.firstSession, planned: true, title: p.next.title, skill: skillOfTitle(p.next.title), precision: 'day' });
  }
  for (const u of s.schedule?.upcoming ?? []) m.push({ kind: 'lesson', date: u.date, planned: true, title: u.title ?? '', skill: null, precision: 'day', confirmed: u.confirmed, time: u.start });
  m.sort(byDate);
  const last = m.at(-1)?.date ?? s.asOf;
  return { voice: 'parent', from, to: last > s.asOf ? last : s.asOf, asOf: s.asOf, journalFrom: a ? from : null, awardsSince: p ? from : null, has: { progress: !!p, attendance: !!a }, moments: m, spans };
}
/** Что было известно к концу этого дня. Счётчики не заглядывают дальше учебного «сегодня» */
export function snapshotAt(t: Timeline, date: IsoDate): Snapshot {
  const planned = date > t.asOf, cut = planned ? t.asOf : date;
  const past = t.moments.filter((m) => !m.planned && m.date <= cut);
  let attended = 0, counted = 0;
  for (const m of past) {
    if (m.kind === 'visits') { attended += m.attended; counted += m.counted; }
    if (m.kind === 'visit' && m.status !== 'excused') { counted++; if (m.status !== 'absent') attended++; }
  }
  return {
    planned,
    accepted: t.has.progress ? past.filter((m) => m.kind === 'award').length : null,
    completed: t.has.progress ? past.filter((m) => m.kind === 'complete').length : null,
    attendance: t.has.attendance && t.journalFrom && cut >= t.journalFrom && counted ? { attended, counted, percent: Math.round((attended / counted) * 100) } : null,
    running: t.spans.filter((s) => s.from <= date && s.to >= date),
    recent: past.filter((m) => m.kind !== 'visit' && m.kind !== 'visits').slice(-3).reverse(),
    ahead: t.moments.filter((m) => m.planned && m.date >= (planned ? date : t.asOf)).slice(0, 3),
  };
}

/* ───────── Паспорт ───────── */
/** Только то, что можно показать друзьям. Посещаемости, статуса, замечаний и ID тут нет по построению */
export type PassportData = { name: string; asOf: IsoDate; skills: Skill[]; completedCount: number; completed: { title: string; cycle: string | null }[]; accepted: string[]; acceptedSince: IsoDate | null; beginner: boolean };
export function passportOf(s: Story): PassportData {
  return {
    name: s.name, asOf: s.asOf, skills: s.skills.length ? s.skills : s.onboarding?.triedSkills ?? [], completedCount: s.completedCount,
    completed: s.workshops.filter((w) => w.state === 'complete').map((w) => ({ title: w.title, cycle: w.cycle })),
    accepted: s.awards.map((a) => a.title).reverse(), acceptedSince: s.awardsSince, beginner: s.onboarding !== null,
  };
}
