import { describe, expect, it } from 'vitest';
import { Timer } from '../../client/next/Timer';
import { clockText, isTimer, pause, REST, resume, timerAt, WORK } from '../../client/next/timer';
import { dash, LANGS, STUDENTS } from '../life/all';
import { BROKEN, close, show } from './kit';

const T0 = 1_000_000, s = { activityId: 'A', startedAt: T0, pausedAt: null };
describe('таймер', () => {
  it('25 минут работы, 5 отдыха, потом конец, сколько бы вкладка ни спала', () => {
    expect(timerAt(s, T0)).toEqual({ phase: 'work', left: WORK });
    expect(timerAt(s, T0 + WORK - 1000)).toEqual({ phase: 'work', left: 1000 });
    expect(timerAt(s, T0 + WORK)).toEqual({ phase: 'rest', left: REST });
    expect(timerAt(s, T0 + 9e9)).toEqual({ phase: 'done', left: 0 });
    expect(timerAt(s, T0 - 5000)).toEqual({ phase: 'work', left: WORK });
  });
  it('пауза останавливает остаток', () => {
    const p = pause(s, T0 + 60_000);
    expect(timerAt(p, T0 + 9e9).left).toBe(WORK - 60_000);
    expect(timerAt(resume(p, T0 + 500_000), T0 + 500_000).left).toBe(WORK - 60_000);
  });
  it('время и проверка записи', () => {
    expect([clockText(WORK), clockText(61_000), clockText(0), clockText(1)]).toEqual(['25:00', '01:01', '00:00', '00:01']);
    expect([isTimer(null), isTimer(s), isTimer({}), isTimer('x'), isTimer({ ...s, startedAt: 'x' })]).toEqual([true, true, false, false, false]);
  });
  it('пишет, что в посещаемость не идёт', () => { for (const id of STUDENTS) for (const lang of LANGS) { const out = show(dash(id), lang, <Timer onClose={close} />); expect(out).toMatch(/в посещаемость это время не идёт|қатысуға есептелмейді/); expect(out).not.toMatch(BROKEN); } });
});
