import type { Activity, Dashboard, HistoryItem, IsoDate } from '@shared/contracts';
import type { StairDoor, StairStep, StepState } from './three/stairs';

/** Одна ступень лестницы = одна настоящая запись в данных ученика */
export type Step = StairStep & { date: IsoDate | null } & ({ kind: 'activity'; activity: Activity } | { kind: 'workshop'; workshop: HistoryItem });
export type Staircase = { steps: Step[]; here: number; door: StairDoor | null };

const AHEAD: Activity['state'][] = ['blocked', 'rework', 'todo', 'pending'];

export function buildStaircase(d: Dashboard): Staircase {
  const past: Step[] = [
    ...d.activities.filter((a) => a.awardedOn).map((a): Step => ({ key: a.id, kind: 'activity', activity: a, state: 'done', date: a.awardedOn })),
    ...d.history.filter((h) => h.status === 'Complete').map((h): Step => ({ key: h.id, kind: 'workshop', workshop: h, state: 'workshop', date: h.endDate })),
  ].sort((a, b) => a.date!.localeCompare(b.date!) || a.key.localeCompare(b.key));

  const goal = d.next ?? d.current;
  let open = [...d.activities.filter((a) => a.state === 'blocked'), ...(goal?.requirements ?? []).filter((a) => a.state !== 'done')];
  if (d.onboarding) {
    // на онбординге впереди по одной вводной активности каждого ещё не попробованного направления
    const seen = new Set<string>(d.onboarding.triedSkills.map((s) => s.id));
    open = d.activities.filter((a) => a.state !== 'done' && !seen.has(a.skill.id) && seen.add(a.skill.id));
  }
  const ahead: Step[] = [...new Map(open.map((a) => [a.id, a])).values()]
    .sort((a, b) => AHEAD.indexOf(a.state) - AHEAD.indexOf(b.state))
    .map((a) => ({ key: a.id, kind: 'activity', activity: a, state: a.state as StepState, date: a.attempts.at(-1)?.date ?? null }));

  return {
    steps: [...past, ...ahead], here: Math.max(0, past.length - 1),
    door: d.next ? { label: d.next.room, open: d.next.doneCount === d.next.totalCount } : d.onboarding ? null : { label: '?', open: false },
  };
}
