import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { AS_OF, loadData } from '../../server/data';
import { buildDashboard } from '../../server/domain';
import type { AttendanceStats, Workshop } from '../../shared/contracts';

/** docs/qa/check.mjs считает по CSV сам. Здесь его итог сравнивается с кабинетом, который отдаёт сервер */
const independent = JSON.parse(execFileSync(process.execPath, ['docs/qa/check.mjs', '--json'], { encoding: 'utf8' })) as any[];
const { study } = loadData('data');
const stats = (s?: AttendanceStats) => ({ visits: s?.attended ?? 0, counted: s?.counted ?? 0, absent: s?.absent ?? 0, percent: s?.percent ?? null });
const ws = (w: Workshop | null) => w && { id: w.id, title: w.title, room: w.room, floor: w.floor, first: w.firstSession, done: w.doneCount, total: w.totalCount };

describe('независимая сверка с CSV', () => {
  it('в сверке все 60 учеников', () => expect(independent).toHaveLength(60));
  it.each(independent.map((r) => [r.id, r]))('%s', (id, mine) => {
    const d = buildDashboard(study, id as string, AS_OF);
    const month = (m: string) => stats(d.attendance.months.find((x) => x.month === m)?.stats);
    expect({
      id: d.learner.id, name: d.learner.firstName, status: d.learner.status, onboarding: d.learner.stage === 'onboarding', coach: d.learner.coach, skills: d.learner.skills.length,
      all: stats(d.attendance.overall), november: month('2026-11'), december: month('2026-12'), visitsInWindow: d.freeze.visitsInWindow, risk: d.freeze.atRisk,
      completed: d.completedCount, current: ws(d.current), next: ws(d.next), blocked: d.activities.filter((a) => a.state === 'blocked').map((a) => a.id).sort(),
      friends: d.friends.length, incoming: d.requests.filter((r) => r.direction === 'incoming').length, outgoing: d.requests.filter((r) => r.direction === 'outgoing').length,
    }).toEqual(mine);
  });
});
