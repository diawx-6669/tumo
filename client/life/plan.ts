/* Что делать на паре: порядок из данных кабинета, без новых расчётов */
import type { Activity, Dashboard } from '@shared/contracts';

export type PlanItem = {
  activity: Activity;
  why: 'fix' | 'required' | 'next';
  /** замечание преподавателя дословно, только у fix */
  feedback: string | null;
  /** воркшоп, для которого активность обязательна */
  workshop: string | null;
};
const MAX = 3;

/** Следующая по направлению: первая несданная после последней принятой, а если таких нет, самая ранняя несданная */
function nextInSkills(d: Dashboard): Activity | undefined {
  const tried = new Set(d.onboarding?.triedSkills.map((s) => s.id));
  const skills = d.onboarding
    ? d.activities.map((a) => a.skill.id).filter((s) => !tried.has(s))
    : [d.next?.skill, d.current?.skill, d.options[0]?.skill, ...d.learner.skills].flatMap((s) => (s ? [s.id] : []));
  for (const id of new Set(skills)) {
    const list = d.activities.filter((a) => a.skill.id === id);
    const found = list.slice(list.findLastIndex((a) => a.state === 'done') + 1).find((a) => a.state === 'todo') ?? list.find((a) => a.state === 'todo');
    if (found) return found;
  }
}

export function buildPlan(d: Dashboard): PlanItem[] {
  // сначала требования следующего воркшопа, потом текущего
  const required = [d.next, d.current].flatMap((w) => (w ? w.requirements.map((r) => ({ id: r.id, workshop: w.title })) : []));
  const workshopOf = (a: Activity) => required.find((r) => r.id === a.id)?.workshop ?? null;
  const rank = (a: Activity) => { const i = required.findIndex((r) => r.id === a.id); return i < 0 ? required.length : i; };
  const byNeed = (state: Activity['state']) => d.activities.filter((a) => a.state === state).sort((a, b) => rank(a) - rank(b));

  const items: PlanItem[] = [
    ...byNeed('rework').map((a) => ({ activity: a, why: 'fix' as const, feedback: a.attempts.at(-1)?.feedback ?? null, workshop: workshopOf(a) })),
    ...byNeed('todo').filter(workshopOf).map((a) => ({ activity: a, why: 'required' as const, feedback: null, workshop: workshopOf(a) })),
  ];
  const next = nextInSkills(d);
  if (next && !items.some((i) => i.activity.id === next.id)) items.push({ activity: next, why: 'next', feedback: null, workshop: null });
  return items.slice(0, MAX);
}

/** Новая попытка меняет ключ, поэтому после свежего замечания старая галочка сама снимается */
export const markKey = (a: Activity) => `${a.id}:${a.attempts.length}`;
