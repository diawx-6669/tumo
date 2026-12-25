import { describe, expect, it } from 'vitest';
import { rejectsOf, SelfCheck } from '../../client/next/SelfCheck';
import { dash, LANGS, STUDENTS } from '../life/all';
import { BROKEN, close, show } from './kit';

describe('проверь себя', () => {
  it('замечания дословно, по галочке на каждое, принятие не обещаем', () => {
    for (const id of STUDENTS) for (const lang of LANGS) {
      const d = dash(id), out = show(d, lang, <SelfCheck onClose={close} />), rework = d.activities.filter((a) => a.state === 'rework');
      for (const a of d.activities.filter((x) => x.state === 'rework' || x.state === 'blocked')) for (const x of rejectsOf(a)) expect(out, id).toContain(x.feedback!);
      expect(out.split('type="checkbox"').length - 1).toBe(rework.reduce((n, a) => n + rejectsOf(a).length, 0));
      expect(out).not.toMatch(BROKEN);
      expect(out).not.toMatch(/точно примут|обязательно примут|гарант/i);
    }
  });
  it('заблокированная ведёт к коучу и без галочек', () => {
    const d = dash('TA-2041'), out = show(d, 'ru', <SelfCheck onClose={close} />);
    expect(out).toContain(d.learner.coach);
    expect(out).toContain('Сначала к коучу');
    expect(out).not.toContain('type="checkbox"');
  });
});
