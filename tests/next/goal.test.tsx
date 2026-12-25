import { describe, expect, it } from 'vitest';
import { GoalCard, goalOf } from '../../client/next/Goal';
import { keyOf, isText, parse, write } from '../../client/next/store';
import { dash, LANGS, STUDENTS } from '../life/all';
import { BROKEN, show } from './kit';

describe('моя цель', () => {
  it('все варианты на выбор, без вариантов блока нет', () => {
    for (const id of STUDENTS) for (const lang of LANGS) {
      const d = dash(id), out = show(d, lang, <GoalCard />);
      if (!d.options.length) { expect(out).toBe(''); continue; }
      for (const o of d.options) expect(out).toContain(o.title);
      expect(out).not.toMatch(BROKEN);
    }
  });
  it('цель, которой больше нет в данных, не показывается', () => {
    const d = dash('TA-2023');
    expect(goalOf(d, d.options[0]!.id)?.title).toBe(d.options[0]!.title);
    expect([goalOf(d, 'W-НЕТ'), goalOf(d, '')]).toEqual([null, null]);
  });
  it('ключ с учеником, испорченная запись и закрытое хранилище не ломают', () => {
    expect(keyOf('goal', 'TA-2023')).not.toBe(keyOf('goal', 'TA-2041'));
    expect([parse('{', isText, ''), parse('[1]', isText, ''), parse(null, isText, ''), parse('"A"', isText, '')]).toEqual(['', '', '', 'A']);
    expect(() => write('qadam-next-x', 'y')).not.toThrow();
  });
});
