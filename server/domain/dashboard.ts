import { createHash } from 'node:crypto';
import type {
  Activity, ActivityState, Attempt, Attendance, AttendanceStats, Dashboard, FreezeReport, FriendRequest, FriendSummary,
  HistoryItem, IsoDate, NextAction, SessionItem, WeekDigest, Workshop, WorkshopInfo, WorkshopOption,
} from '../../shared/contracts';
import { SKILLS } from '../../shared/skills';
import { addDays, datesOn, mondayOf, weekdayOf } from './dates';
import type { ActivityRow, StudyData, WorkshopRow } from './types';

const SELF_LEARNING_ROOM = { room: 'SL', floor: 3 as const };
const FREEZE_WINDOW_DAYS = 14;

export const attendanceStats = (rows: { status: Attendance['status'] }[]): AttendanceStats => {
  const n = (s: Attendance['status']) => rows.filter((r) => r.status === s).length;
  const present = n('present'), late = n('late'), absent = n('absent'), excused = n('excused');
  const attended = present + late;
  const counted = attended + absent;
  return { present, late, absent, excused, attended, counted, percent: counted ? Math.round((100 * attended) / counted) : null };
};

export const activityState = (attempts: Attempt[]): ActivityState => {
  if (attempts.some((a) => a.status === 'Award')) return 'done';
  if (attempts.filter((a) => a.status === 'Reject').length >= 3) return 'blocked';
  const last = attempts.at(-1);
  if (!last) return 'todo';
  return last.status === 'Pending' ? 'pending' : 'rework';
};

/** Непрозрачная ссылка на связь двух учеников: ID друга в браузер не уходит */
export const friendRef = (a: string, b: string) => createHash('sha256').update(`qadam|${a}|${b}`).digest('hex').slice(0, 12);

const isVisit = (s: Attendance['status']) => s === 'present' || s === 'late';

const freezeReport = (status: Dashboard['learner']['status'], records: Attendance[], asOf: IsoDate): FreezeReport => {
  const window = { from: addDays(asOf, -FREEZE_WINDOW_DAYS), to: addDays(asOf, -1) };
  const windowRecords = records.filter((r) => r.date >= window.from && r.date <= window.to);
  const visitsInWindow = windowRecords.filter((r) => isVisit(r.status)).length;
  const reason = status === 'Freeze' ? 'account-frozen' : visitsInWindow === 0 ? 'no-visits' : null;
  const lastVisit = records.filter((r) => isVisit(r.status)).at(-1)?.date ?? null;
  return {
    status, atRisk: reason !== null, reason, window, windowRecords, visitsInWindow, lastVisit,
    safeUntil: reason === null && lastVisit ? addDays(lastVisit, FREEZE_WINDOW_DAYS) : null,
  };
};

export function buildDashboard(data: StudyData, learnerId: string, asOf: IsoDate): Dashboard {
  const me = data.learners.find((l) => l.id === learnerId);
  if (!me) throw new Error('UNKNOWN_LEARNER');

  /* активности */
  const attemptsBy = new Map<string, Attempt[]>();
  for (const t of data.attempts) {
    if (t.learnerId !== learnerId) continue;
    const list = attemptsBy.get(t.activityId) ?? [];
    list.push({ n: t.n, date: t.date, status: t.status, feedback: t.feedback });
    attemptsBy.set(t.activityId, list);
  }
  const toActivity = (a: ActivityRow): Activity => {
    const attempts = [...(attemptsBy.get(a.id) ?? [])].sort((x, y) => x.n - y.n);
    const awards = attempts.filter((t) => t.status === 'Award').map((t) => t.date).sort();
    return {
      id: a.id, title: a.title, skill: a.skill, branch: a.branch, requiredForLevel: a.requiredForLevel,
      state: activityState(attempts), attempts, rejects: attempts.filter((t) => t.status === 'Reject').length, awardedOn: awards[0] ?? null,
    };
  };
  const all = data.activities.map(toActivity);
  const mySkills = new Set(me.skills.map((s) => s.id));
  const onboardingStage = me.stage === 'onboarding';
  const activities = all.filter((a) => mySkills.has(a.skill.id) || a.attempts.length > 0 || (onboardingStage && a.branch === 'Orientation'));

  /* воркшопы */
  const info = (w: WorkshopRow): WorkshopInfo => ({
    id: w.id, title: w.title, skill: w.skill, level: w.level, cycle: w.cycle, leader: w.leader, room: w.room, floor: w.floor,
    days: w.days, start: w.start, end: w.end, startDate: w.startDate, endDate: w.endDate,
    firstSession: datesOn(w.startDate, w.endDate, w.days)[0] ?? w.startDate, sessions: w.sessions,
  });
  const requirementsOf = (w: WorkshopRow) => all.filter((a) => a.skill.id === w.skill.id && a.requiredForLevel === w.level);
  const mine = data.subscriptions
    .filter((s) => s.learnerId === learnerId)
    .map((s) => ({ status: s.status, row: data.workshops.find((w) => w.id === s.workshopId)! }));
  const toWorkshop = (status: Workshop['status']): Workshop | null => {
    const hit = mine.find((m) => m.status === status);
    if (!hit) return null;
    const requirements = requirementsOf(hit.row);
    return { ...info(hit.row), status, requirements, doneCount: requirements.filter((r) => r.state === 'done').length, totalCount: requirements.length };
  };
  const current = toWorkshop('Ongoing');
  const next = toWorkshop('Subscribed');
  const history: HistoryItem[] = mine
    .map((m) => ({ ...info(m.row), status: m.status }))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  const passedOrTaken = new Set(mine.filter((m) => ['Complete', 'Ongoing', 'Subscribed'].includes(m.status)).map((m) => `${m.row.skill.id}:${m.row.level}`));
  const options: WorkshopOption[] = data.workshops
    .filter((w) => w.startDate > asOf && mySkills.has(w.skill.id) && !passedOrTaken.has(`${w.skill.id}:${w.level}`))
    .map((w) => {
      const req = requirementsOf(w);
      const missing = req.filter((r) => r.state !== 'done').map((r) => ({ id: r.id, title: r.title, state: r.state }));
      return {
        ...info(w), missing, totalCount: req.length, doneCount: req.length - missing.length,
        sameSlot: w.start === me.pairStart && w.days.join() === me.pairDays.join(),
      };
    })
    .sort((a, b) => Number(b.sameSlot) - Number(a.sameSlot) || a.missing.length - b.missing.length || a.firstSession.localeCompare(b.firstSession));

  /* посещаемость */
  const titleOf = (id: string | null) => (id ? data.workshops.find((w) => w.id === id)?.title ?? null : null);
  const myRows = data.attendance.filter((r) => r.learnerId === learnerId && r.date < asOf).sort((a, b) => a.date.localeCompare(b.date));
  const records: Attendance[] = myRows.map((r) => ({ date: r.date, mode: r.mode, workshopTitle: titleOf(r.workshopId), status: r.status }));
  const months = [...new Set(records.map((r) => r.date.slice(0, 7)))].sort()
    .map((month) => ({ month, stats: attendanceStats(records.filter((r) => r.date.startsWith(month))) }));
  const freeze = freezeReport(me.status, records, asOf);

  /* расписание: прошлое из журнала, будущее по записи и паре */
  const frozen = me.status === 'Freeze';
  const past: SessionItem[] = myRows.map((r) => {
    const w = r.workshopId ? data.workshops.find((x) => x.id === r.workshopId) : undefined;
    return {
      date: r.date, weekday: weekdayOf(r.date), start: w?.start ?? me.pairStart, end: w?.end ?? me.pairEnd, kind: r.mode, confirmed: true,
      title: w?.title ?? null, leader: w?.leader ?? null, ...(w ? { room: w.room, floor: w.floor } : SELF_LEARNING_ROOM), mark: r.status,
    };
  });
  const cycles = [...new Set(data.workshops.map((w) => w.cycle))].map((c) => {
    const ws = data.workshops.filter((w) => w.cycle === c);
    return { from: ws.map((w) => w.startDate).sort()[0]!, to: ws.map((w) => w.endDate).sort().at(-1)! };
  });
  const horizon = cycles.map((c) => c.to).sort().at(-1) ?? asOf;
  const taken = [current, next].filter((w): w is Workshop => w !== null);
  const future: SessionItem[] = datesOn(asOf, horizon, [1, 2, 3, 4, 5, 6, 7]).flatMap((date): SessionItem[] => {
    const weekday = weekdayOf(date);
    const w = taken.find((x) => date >= x.startDate && date <= x.endDate && x.days.includes(weekday));
    if (w) return [{ date, weekday, start: w.start, end: w.end, kind: 'workshop', confirmed: !frozen, title: w.title, leader: w.leader, room: w.room, floor: w.floor, mark: null }];
    if (!me.pairDays.includes(weekday)) return [];
    const inCycle = cycles.some((c) => date >= c.from && date <= c.to);
    const base = { date, weekday, start: me.pairStart, end: me.pairEnd, title: null, leader: null, mark: null };
    return inCycle
      ? [{ ...base, kind: onboardingStage ? 'onboarding' : 'self-learning', confirmed: !frozen, ...SELF_LEARNING_ROOM }]
      : [{ ...base, kind: 'regular', confirmed: false, room: null, floor: null }];
  });
  const sessions = [...past, ...future];
  const nextSession = future[0] ?? null;

  /* недели */
  const weeks: WeekDigest[] = [];
  const firstDay = records[0]?.date;
  if (firstDay) {
    for (let from = mondayOf(asOf); from >= mondayOf(firstDay); from = addDays(from, -7)) {
      const to = addDays(from, 6);
      const s = attendanceStats(records.filter((r) => r.date >= from && r.date <= to));
      weeks.push({
        from, to, attended: s.attended, counted: s.counted,
        awards: activities.filter((a) => a.awardedOn && a.awardedOn >= from && a.awardedOn <= to).map((a) => ({ id: a.id, title: a.title })),
      });
    }
  }

  /* друзья и заявки */
  const person = (id: string) => data.learners.find((l) => l.id === id)!;
  const friends: FriendSummary[] = [];
  const requests: FriendRequest[] = [];
  for (const f of data.friends) {
    if (f.from !== learnerId && f.to !== learnerId) continue;
    const otherId = f.from === learnerId ? f.to : f.from;
    const { firstName, lastName } = person(otherId);
    const common = { ref: friendRef(learnerId, otherId), firstName, lastName, since: f.since };
    if (f.status === 'accepted') friends.push({ ...common, meet: null });
    else requests.push({ ...common, direction: f.from === learnerId ? 'outgoing' : 'incoming', hidden: false });
  }
  const byName = (a: { firstName: string; lastName: string }, b: { firstName: string; lastName: string }) =>
    a.firstName.localeCompare(b.firstName, 'ru') || a.lastName.localeCompare(b.lastName, 'ru');
  friends.sort(byName);
  requests.sort(byName);

  /* онбординг: направление попробовано, если принята хотя бы одна вводная активность */
  const tried = new Set(all.filter((a) => a.branch === 'Orientation' && a.state === 'done').map((a) => a.skill.id));
  const onboarding = onboardingStage ? { triedSkills: SKILLS.filter((s) => tried.has(s.id)), total: SKILLS.length } : null;

  const actions = nextActions({ me, freeze, activities, current, next, options, onboarding });
  return {
    asOf,
    learner: {
      id: me.id, firstName: me.firstName, lastName: me.lastName, age: me.age, stage: me.stage, status: me.status, skills: me.skills, coach: me.coach,
      pair: { days: me.pairDays, start: me.pairStart, end: me.pairEnd }, joinedDate: me.joinedDate, coachSince: me.coachSince,
    },
    nextAction: actions[0]!, actions, current, next, options, history,
    completedCount: history.filter((h) => h.status === 'Complete').length,
    activities, onboarding, attendance: { overall: attendanceStats(records), months, records }, freeze, sessions, nextSession, weeks, friends, requests,
  };
}

const STATE_ORDER: ActivityState[] = ['rework', 'todo', 'pending'];

/** Порядок из брифа: Freeze → риск → блокировка → требования следующей записи → требования текущей → готов → онбординг / выбор */
function nextActions(p: {
  me: StudyData['learners'][number]; freeze: FreezeReport; activities: Activity[]; current: Workshop | null; next: Workshop | null;
  options: WorkshopOption[]; onboarding: Dashboard['onboarding'];
}): NextAction[] {
  const { me, freeze, next, current } = p;
  const out: NextAction[] = [];
  if (freeze.status === 'Freeze') out.push({ code: 'FROZEN', target: { screen: 'attendance', focus: 'risk' }, coach: me.coach });
  else if (freeze.atRisk) {
    out.push({
      code: 'AT_RISK', target: { screen: 'attendance', focus: 'risk' }, from: freeze.window.from, to: freeze.window.to,
      missed: freeze.windowRecords.filter((r) => r.status === 'absent').map((r) => r.date), coach: me.coach,
    });
  }
  for (const a of p.activities) {
    if (a.state === 'blocked') {
      out.push({
        code: 'BLOCKED', target: { screen: 'path', activityId: a.id }, activityId: a.id, activityTitle: a.title,
        feedback: a.attempts.at(-1)?.feedback ?? '', coach: me.coach,
      });
    }
  }
  const pushMissing = (w: Workshop) => {
    const open = w.requirements.filter((r) => STATE_ORDER.includes(r.state)).sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
    for (const r of open) {
      out.push({
        code: r.state === 'rework' ? 'FIX' : r.state === 'pending' ? 'WAIT' : 'SUBMIT',
        target: { screen: 'path', activityId: r.id }, activityId: r.id, activityTitle: r.title,
        feedback: r.state === 'rework' ? r.attempts.at(-1)?.feedback ?? null : null,
        workshopTitle: w.title, forNext: w.status === 'Subscribed', done: w.doneCount, total: w.totalCount,
      });
    }
  };
  if (next && next.doneCount < next.totalCount) pushMissing(next);
  if (next && next.doneCount === next.totalCount) {
    out.push({
      code: 'READY', target: { screen: 'map', roomId: next.room }, workshopTitle: next.title, date: next.firstSession, start: next.start,
      room: next.room, floor: next.floor, total: next.totalCount,
    });
  }
  if (current && current.doneCount < current.totalCount) pushMissing(current);
  if (p.onboarding) {
    out.push({ code: 'ONBOARDING', target: { screen: 'path' }, tried: p.onboarding.triedSkills.length, total: p.onboarding.total, coach: me.coach });
  } else if (!next) out.push({ code: 'CHOOSE', target: { screen: 'path' }, options: p.options.length, coach: me.coach });
  return out;
}
