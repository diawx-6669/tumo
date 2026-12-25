import { describe, expect, it } from 'vitest';
import { AS_OF, loadData } from '../../../server/data';
import { buildDashboard } from '../../../server/domain';
import { hero, levelOf, move, type Level } from '../../../client/wow/5/level';

const { study } = loadData('data');
const all = study.learners.map((l) => buildDashboard(study, l.id, AS_OF));
/** Бот идёт к следующей ступени и прыгает, как это делает ученик. Возвращает секунды */
const play = (level: Level) => {
  const h = hero(), dt = 1 / 120;
  let time = 0, goal = 1;
  while (goal < level.steps.length) {
    const to = level.steps[goal]!, start = time;
    while (h.on !== goal) {
      const gap = to.x - h.x;
      expect(move(h, level, { dir: Math.abs(gap) < 0.15 ? 0 : Math.sign(gap), jump: h.on === goal - 1 }, dt)).not.toBe('fell');
      time += dt;
      if (time - start > 2.5) throw new Error(`до ступени ${goal} не допрыгнуть`);
    }
    goal++;
  }
  return time;
};

describe('«Игра по твоему пути»: все 60 учеников', () => {
  it.each(all.map((d) => [d.learner.id, d] as const))('%s: до каждой ступени можно допрыгнуть', (_, d) => {
    const level = levelOf(d), real = level.steps.flatMap((s) => s.lot ?? []), time = play(level);
    // бот не думает и не ошибается: человеку нужно примерно вдвое больше, это и есть 60–90 секунд
    expect(time).toBeGreaterThan(28); expect(time).toBeLessThan(45);
    expect(real.map((r) => r.date)).toEqual(real.map((r) => r.date).sort());
    expect(real.map((r) => r.title).sort()).toEqual([...d.activities.filter((a) => a.state !== 'todo').map((a) => a.title), ...d.history.filter((h) => ['Complete', 'Participated', 'Ongoing'].includes(h.status)).map((h) => h.title)].sort());
    for (const s of level.steps) if (s.lot?.kind === 'tower' || s.lot?.kind === 'rising') expect(s.save).toBe(true);
    expect(level.door?.title ?? null).toBe(d.next?.title ?? null);
    expect(levelOf(structuredClone(d))).toEqual(level);
  });
  it('упал: возврат на последнее сохранение', () => {
    const level = levelOf(all[0]!), i = level.steps.findIndex((s, k) => k > 0 && s.save), h = { ...hero(), save: i, on: -1, x: 4.7, y: level.steps[i]!.y - 4.99, vy: -5 };
    level.steps.splice(1, i - 1);
    level.steps.forEach((s, k) => { if (k === 1) h.save = k; else if (k === 0) s.y = -99; });
    expect(move(h, level, { dir: 0, jump: false }, 0.05)).toBe('fell');
    expect([h.on, h.y]).toEqual([1, level.steps[1]!.y]);
  });
  it('фамилии, ID и замечаний в уровне нет', () => {
    for (const d of all) { const text = JSON.stringify(levelOf(d)); for (const bad of [d.learner.id, d.learner.lastName, ...d.activities.flatMap((a) => a.attempts.flatMap((t) => t.feedback ?? []))]) expect(text).not.toContain(bad); }
  });
});
