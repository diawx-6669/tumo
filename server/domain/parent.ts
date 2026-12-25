import type { Dashboard, ParentSummary, ShareSection, ShareSections } from '../../shared/contracts';

const ORDER: ShareSection[] = ['progress', 'attendance', 'schedule', 'coach'];

/**
 * Единственное место, где кабинет превращается в сводку для родителя.
 * Поля перечислены поимённо: новое поле Dashboard сюда само не попадёт.
 * Предпросмотр ученика и настоящая ссылка вызывают одну и ту же функцию.
 */
export function buildParentSummary(d: Dashboard, allowed: ShareSections): ParentSummary {
  const out: ParentSummary = {
    childName: d.learner.firstName,
    asOf: d.asOf,
    sections: ORDER.filter((s) => allowed[s]),
    weeks: allowed.progress || allowed.attendance
      ? d.weeks.map((w) => ({
          from: w.from, to: w.to,
          ...(allowed.attendance ? { visits: { attended: w.attended, counted: w.counted } } : {}),
          ...(allowed.progress ? { awards: w.awards.map((a) => a.title) } : {}),
        }))
      : [],
  };
  if (allowed.progress) {
    out.progress = {
      stage: d.learner.stage,
      skills: d.learner.skills,
      completedCount: d.completedCount,
      completed: d.history.filter((h) => h.status === 'Complete').map((h) => ({ title: h.title, cycle: h.cycle })),
      current: d.current && { title: d.current.title, endDate: d.current.endDate },
      next: d.next && {
        title: d.next.title, firstSession: d.next.firstSession, done: d.next.doneCount, total: d.next.totalCount,
        requirements: d.next.requirements.map((r) => ({ title: r.title, done: r.state === 'done' })),
      },
      onboarding: d.onboarding && { tried: d.onboarding.triedSkills.length, total: d.onboarding.total },
    };
  }
  if (allowed.attendance) {
    out.attendance = {
      status: d.freeze.status, atRisk: d.freeze.atRisk, lastVisit: d.freeze.lastVisit,
      overall: d.attendance.overall, months: d.attendance.months,
    };
  }
  if (allowed.schedule) {
    out.schedule = {
      pair: d.learner.pair,
      upcoming: d.sessions.filter((s) => s.date >= d.asOf).slice(0, 4).map((s) => ({
        date: s.date, start: s.start, end: s.end, kind: s.kind, confirmed: s.confirmed, room: s.room, floor: s.floor,
        // название воркшопа относится к успехам: без разрешения progress родитель видит только время и место
        title: allowed.progress ? s.title : null,
      })),
    };
  }
  if (allowed.coach) out.coach = { name: d.learner.coach };
  return out;
}
