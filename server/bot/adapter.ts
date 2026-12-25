/** Кабинет → типы Telegram-бота (telegram-bot/src/providers/types.ts). Здесь ничего не считаем: только переименовываем готовые поля */
import type { Activity, ActivityState, Attendance, AttendanceStats, Dashboard, IsoDate, LessonMode, NextAction, SessionItem, Skill, Workshop, WorkshopInfo } from '../../shared/contracts';

const STATE: Record<ActivityState, string> = { done: 'done', rework: 'rejected', pending: 'pending', blocked: 'locked', todo: 'new' };
const skill = (s: Skill) => s.ru;

const workshop = (w: WorkshopInfo, status: string | null) => ({
  id: w.id, title: w.title, skill: skill(w.skill), level: w.level, leader: w.leader, room: w.room, floor: w.floor, days: w.days,
  time: `${w.start}-${w.end}`, startDate: w.startDate, endDate: w.endDate, firstSession: w.firstSession, sessions: w.sessions, status,
});
const activity = (a: Activity) => ({
  id: a.id, title: a.title, skill: skill(a.skill), branch: a.branch, requiredForLevel: a.requiredForLevel, state: STATE[a.state],
  attempts: a.attempts.map((t) => ({ number: t.n, date: t.date, status: t.status, feedback: t.feedback ?? '' })),
});
const stats = (s: AttendanceStats) => ({ present: s.present, late: s.late, absent: s.absent, excused: s.excused, visited: s.attended, counted: s.counted, percent: s.percent });
const record = (r: Attendance) => ({ date: r.date, kind: r.mode, workshopTitle: r.workshopTitle, status: r.status });
const prerequisites = (w: Workshop | null) =>
  w && { workshop: workshop(w, w.status), activities: w.requirements.map(activity), done: w.doneCount, total: w.totalCount };

/** Вне циклов формат занятия данными не подтверждён: в бот такие дни не отдаём */
const sessionsOf = (d: Dashboard) => d.sessions.filter((s): s is SessionItem & { kind: LessonMode } => s.kind !== 'regular').map((s) => {
  const w = s.kind === 'workshop' ? d.history.find((h) => h.title === s.title && s.date >= h.startDate && s.date <= h.endDate) : undefined;
  return {
    date: s.date, startTime: s.start, endTime: s.end, kind: s.kind, workshop: w ? workshop(w, w.status) : null,
    roomId: s.room ?? 'SL', floor: s.floor ?? 3, attendance: s.mark, confirmed: s.confirmed,
  };
});

/** Шаг тот же, что на главной сайта: actions[0] */
function step(d: Dashboard, a: NextAction) {
  const absences = d.freeze.windowRecords.filter((r) => r.status === 'absent').map((r) => r.date);
  const find = (id: string) => activity(d.activities.find((x) => x.id === id) ?? [d.next, d.current].flatMap((w) => w?.requirements ?? []).find((x) => x.id === id)!);
  const session = sessionsOf(d).find((s) => s.date >= d.asOf);
  switch (a.code) {
    case 'FROZEN': return { kind: 'frozen', absences };
    case 'AT_RISK': return { kind: 'freeze-risk', absences };
    case 'BLOCKED': {
      const w = [d.next, d.current].find((x) => x?.requirements.some((r) => r.id === a.activityId));
      return { kind: 'locked', activity: find(a.activityId), ...(w ? { workshop: workshop(w, w.status), prerequisites: { done: w.doneCount, total: w.totalCount } } : {}) };
    }
    case 'FIX': case 'SUBMIT': case 'WAIT': {
      const w = (a.forNext ? d.next : d.current)!;
      return { kind: { FIX: 'rejected', SUBMIT: 'prerequisite', WAIT: 'pending' }[a.code], activity: find(a.activityId), workshop: workshop(w, w.status), prerequisites: { done: a.done, total: a.total } };
    }
    case 'READY': return { kind: 'prepare', workshop: workshop(d.next!, 'Subscribed'), prerequisites: { done: d.next!.doneCount, total: d.next!.totalCount } };
    case 'ONBOARDING': case 'CHOOSE': return session ? { kind: 'session', session } : { kind: 'none' };
  }
}

export type BotQuery = { target?: string; from?: IsoDate; to?: IsoDate };
export const botView = (d: Dashboard) => ({
  '/me/profile': () => ({
    firstName: d.learner.firstName, lastName: d.learner.lastName, age: d.learner.age, stage: d.learner.stage === 'onboarding' ? 'Онбординг' : 'Self-learning',
    accountStatus: d.learner.status, skills: d.learner.skills.map(skill), pairDays: d.learner.pair.days, pairTime: `${d.learner.pair.start}-${d.learner.pair.end}`,
    joinedDate: d.learner.joinedDate, academicToday: d.asOf,
    friends: { accepted: d.friends.length, incoming: d.requests.filter((r) => r.direction === 'incoming').length, outgoing: d.requests.filter((r) => r.direction === 'outgoing').length },
  }),
  '/me/coach': () => (d.learner.coach ? { name: d.learner.coach, assignedDate: d.learner.coachSince } : null),
  '/me/attendance': () => ({
    overall: stats(d.attendance.overall), months: Object.fromEntries(d.attendance.months.map((m) => [m.month, stats(m.stats)])),
    records: d.attendance.records.map(record), lastVisit: d.freeze.lastVisit,
  }),
  '/me/freeze-risk': () => ({ accountStatus: d.freeze.status, atRisk: d.freeze.atRisk, windowStart: d.freeze.window.from, windowEnd: d.freeze.window.to, windowRecords: d.freeze.windowRecords.map(record) }),
  '/me/workshops/current': () => d.current && workshop(d.current, 'Ongoing'),
  '/me/workshops/next': () => d.next && workshop(d.next, 'Subscribed'),
  '/me/activities': () => d.activities.map(activity),
  '/me/prerequisites': (q: BotQuery) => prerequisites(q.target === 'current' ? d.current : d.next),
  '/me/schedule': (q: BotQuery) => sessionsOf(d).filter((s) => s.date >= (q.from ?? '') && s.date <= (q.to ?? '')),
  '/me/next-session': () => sessionsOf(d).find((s) => s.date >= d.asOf) ?? null,
  '/me/recommendations': () => ({
    step: step(d, d.nextAction),
    workshops: d.next ? [] : d.options.map((o) => ({ workshop: workshop(o, null), matchesPair: o.sameSlot, prerequisitesDone: o.doneCount, prerequisitesTotal: o.totalCount })),
  }),
  '/me/achievements': () => {
    const done = d.activities.filter((a) => a.state === 'done');
    const bySkill = new Map<string, number>();
    for (const a of done) bySkill.set(skill(a.skill), (bySkill.get(skill(a.skill)) ?? 0) + 1);
    return {
      completedWorkshops: d.history.filter((h) => h.status === 'Complete').map((h) => workshop(h, h.status)),
      otherWorkshops: d.history.filter((h) => ['Participated', 'Incomplete', 'Withdrawn'].includes(h.status)).map((h) => workshop(h, h.status)),
      awardedActivities: done.length, awardedBySkill: [...bySkill].map(([s, count]) => ({ skill: s, count })).sort((a, b) => b.count - a.count),
    };
  },
});
