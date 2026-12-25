import { describe, expect, it } from 'vitest';
import { Compare, togglePick } from '../../client/next/Compare';
import { dash, LANGS, STUDENTS } from '../life/all';
import { BROKEN, close, show } from './kit';

describe('сравнить воркшопы', () => {
  it('первые два варианта сразу рядом со всеми фактами', () => {
    for (const id of STUDENTS) for (const lang of LANGS) {
      const d = dash(id), out = show(d, lang, <Compare onClose={close} />);
      expect(out).not.toMatch(BROKEN);
      expect(out.includes('<table')).toBe(d.options.length > 1);
      if (d.options.length > 1) for (const o of d.options.slice(0, 2)) for (const x of [o.leader, o.start, ...o.missing.map((m) => m.title)]) expect(out, id).toContain(x);
    }
  });
  it('больше трёх не выбрать', () => expect([togglePick(['a', 'b', 'c'], 'd'), togglePick(['a', 'b'], 'c'), togglePick(['a', 'b'], 'a')]).toEqual([['a', 'b', 'c'], ['a', 'b', 'c'], ['b']]));
});
