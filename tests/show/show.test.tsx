import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { morph } from '../../client/show/motion';
import { closeForever, isFirst } from '../../client/show/StartHere';
import { WeekSheet } from '../../client/show/WeekSheet';
import { clean, dash, LANGS, STUDENTS } from '../life/all';

afterEach(() => vi.unstubAllGlobals());
const week = Array.from({ length: 7 }, (_, i) => `2026-12-${21 + i}`);

describe('лист «Моя неделя»', () => {
  it.each(STUDENTS)('%s: есть все пары недели, нет замечаний, процентов и пропусков', (id) => {
    const d = dash(id);
    for (const language of LANGS) {
      const html = clean(renderToStaticMarkup(<WeekSheet d={d} days={week} language={language} />));
      for (const s of d.sessions.filter((x) => week.includes(x.date))) expect(html).toContain(clean(`${s.start}–${s.end}`));
      for (const a of d.activities) for (const x of a.attempts) if (x.feedback) expect(html).not.toContain(clean(x.feedback));
      expect(html).not.toMatch(/%|Freeze|пропуск|қалдыр/i);
    }
  });
});

describe('начни отсюда', () => {
  it('закрывается навсегда и отдельно для каждого ученика', () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) });
    expect(isFirst('TA-2023')).toBe(true);
    closeForever('TA-2023');
    expect([isFirst('TA-2023'), isFirst('TA-2005')]).toEqual([false, true]);
  });
});

describe('переходы', () => {
  const run = (reduce: boolean, start?: unknown) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
    vi.stubGlobal('document', { documentElement: { dataset: {} }, startViewTransition: start });
    const update = vi.fn();
    morph('screen', update);
    return update;
  };
  it('без поддержки браузера вид меняется сразу', () => expect(run(false)).toHaveBeenCalledOnce());
  it('при «меньше движения» анимация не запускается', () => { const start = vi.fn(); expect(run(true, start)).toHaveBeenCalledOnce(); expect(start).not.toHaveBeenCalled(); });
});
