import { describe, expect, it } from 'vitest';
import { Book, buildBook } from '../../client/next/Book';
import { dash, LANGS, STUDENTS } from '../life/all';
import { BROKEN, close, show } from './kit';

describe('книга замечаний', () => {
  it('все Reject, новые сверху, итог сходится с данными', () => {
    for (const id of STUDENTS) {
      const d = dash(id), b = buildBook(d), back = d.activities.filter((a) => a.rejects > 0);
      expect(b.remarks).toHaveLength(d.activities.reduce((n, a) => n + a.rejects, 0));
      expect([b.total, b.accepted], id).toEqual([back.length, back.filter((a) => a.state === 'done').length]);
      const dates = b.remarks.map((r) => r.attempt.date);
      expect(dates).toEqual([...dates].sort().reverse());
      expect(b.skills.reduce((n, s) => n + buildBook(d, s.id).remarks.length, 0)).toBe(b.remarks.length);
      for (const lang of LANGS) { const out = show(d, lang, <Book onClose={close} />); expect(out).not.toMatch(BROKEN); for (const r of b.remarks) expect(out).toContain(r.attempt.feedback!); }
    }
  });
  it('без замечаний говорит об этом', () => expect(show(dash('TA-2012'), 'ru', <Book onClose={close} />)).toContain('Замечаний нет'));
});
