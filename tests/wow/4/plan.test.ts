import { describe, expect, it } from 'vitest';
import { AS_OF, loadData } from '../../../server/data';
import { buildDashboard } from '../../../server/domain';
import { BUILD, GROW, planOf } from '../../../client/wow/4/plan';

const { study } = loadData('data');
const all = study.learners.map((l) => buildDashboard(study, l.id, AS_OF));

describe('«Твой город»: все 60 учеников', () => {
  it('один ученик всегда получает один город, у разных города разные', () => {
    expect(all).toHaveLength(60);
    for (const d of all) expect(planOf(structuredClone(d))).toEqual(planOf(d));
    expect(new Set(all.map((d) => { const { seed: _, name: __, ...shape } = planOf(d); return JSON.stringify(shape); })).size).toBe(60);
  });
  it.each(all.map((d) => [d.learner.id, d] as const))('%s: каждое здание из данных, ничего лишнего', (_, d) => {
    const p = planOf(d), of = (k: string) => p.lots.filter((l) => l.kind === k).map((l) => l.title).sort();
    expect(of('house')).toEqual(d.activities.filter((a) => a.state === 'done').map((a) => a.title).sort());
    expect(of('site')).toEqual(d.activities.filter((a) => ['rework', 'pending', 'blocked'].includes(a.state)).map((a) => a.title).sort());
    expect(of('tower')).toEqual(d.history.filter((h) => h.status === 'Complete' || h.status === 'Participated').map((h) => h.title).sort());
    expect(of('rising')).toEqual(d.history.filter((h) => h.status === 'Ongoing').map((h) => h.title).sort());
    expect(of('ahead')).toEqual(d.history.filter((h) => h.status === 'Subscribed').map((h) => h.title).sort());
    // по датам и за 20 секунд
    expect(p.lots.map((l) => l.date)).toEqual(p.lots.map((l) => l.date).sort());
    for (const l of p.lots) expect(l.at + GROW).toBeLessThanOrEqual(BUILD + 1e-9);
    // дома не налезают друг на друга и стоят в своём районе
    for (const [i, a] of p.lots.entries()) {
      for (const b of p.lots.slice(i + 1)) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2).toBe(true);
      const home = p.cells.find((c) => c.skill?.id === a.skill.id)!;
      expect(Math.max(Math.abs(a.x - home.x) + a.w / 2, Math.abs(a.z - home.z) + a.d / 2)).toBeLessThanOrEqual(p.size / 2);
    }
  });
  it('фамилии, ID, коуча и замечаний в плане нет', () => {
    for (const d of all) {
      const text = JSON.stringify(planOf(d));
      expect(text).not.toContain(d.learner.id);
      expect(text).not.toContain(d.learner.lastName);
      expect(text).not.toContain(d.learner.coach);
      for (const a of d.activities) for (const t of a.attempts) if (t.feedback) expect(text).not.toContain(t.feedback);
    }
  });
});
