import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Dashboard } from '../../shared/contracts';
import { PairPlan } from '../../client/life';
import { buildPlan, markKey } from '../../client/life/plan';
import { clean, dash, LANGS, STUDENTS } from './all';

const html = (d: Dashboard, language: 'ru' | 'kk' = 'ru') => clean(renderToStaticMarkup(<PairPlan dashboard={d} language={language} onNavigate={() => {}} />));
const ORDER = ['fix', 'required', 'next'];

describe('план на пару', () => {
  it.each(STUDENTS)('%s: от одного до трёх дел в нужном порядке, без сданного, заблокированного и того, что на проверке', (id) => {
    const d = dash(id), plan = buildPlan(d);
    expect(plan.length).toBeGreaterThanOrEqual(1);
    expect(plan.length).toBeLessThanOrEqual(3);
    expect(new Set(plan.map((i) => i.activity.id)).size).toBe(plan.length);
    expect(plan.map((i) => ORDER.indexOf(i.why))).toEqual(plan.map((i) => ORDER.indexOf(i.why)).sort());
    for (const i of plan) {
      expect(i.activity.state).toBe(i.why === 'fix' ? 'rework' : 'todo');
      if (i.why === 'fix') expect(i.feedback).toBe(i.activity.attempts.at(-1)!.feedback);
      if (i.why === 'required') expect([d.next?.title, d.current?.title]).toContain(i.workshop);
    }
    const rework = d.activities.filter((a) => a.state === 'rework').length;
    expect(plan.filter((i) => i.why === 'fix')).toHaveLength(Math.min(3, rework));
    for (const lang of LANGS) {
      const out = html(d, lang);
      expect(out).not.toMatch(/undefined|null|NaN/);
      for (const i of plan) { expect(out).toContain(i.activity.title); if (i.feedback) expect(out).toContain(i.feedback); }
      if (d.nextSession?.kind === 'workshop') expect(out).toContain(d.nextSession.title);
    }
  });
  it('TA-2020: исправление, затем обязательное для следующего воркшопа', () => {
    expect(buildPlan(dash('TA-2020')).map((i) => [i.why, i.workshop])).toEqual([['fix', expect.anything()], ['required', 'Game Development Level 1'], ['required', 'Game Development Level 1']]);
  });
  it('онбординг: направление, которое ещё не пробовали', () => {
    const d = dash('TA-2012');
    expect(d.onboarding!.triedSkills.map((s) => s.id)).not.toContain(buildPlan(d)[0]!.activity.skill.id);
  });
  it('нечего делать: объясняет, что дальше', () => {
    const d = dash('TA-2004');
    const out = html({ ...d, activities: d.activities.map((a) => ({ ...a, state: 'done' })), next: null, current: null });
    expect(out).toContain('Новых дел нет');
    expect(out).toContain(d.learner.coach);
  });
  it('подпись под галочкой честная, после новой попытки галочка снимается', () => {
    const d = dash('TA-2023'), a = buildPlan(d)[0]!.activity;
    expect(html(d)).toContain('в TUMO она не уходит');
    expect(markKey({ ...a, attempts: [...a.attempts, a.attempts[0]!] })).not.toBe(markKey(a));
  });
});
