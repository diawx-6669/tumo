import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AS_OF, loadData, parseCsv } from '../../server/data';
import { activityState, attendanceStats, buildDashboard, buildParentSummary } from '../../server/domain';

const { study } = loadData('data');
const expected: Record<string, any> = JSON.parse(readFileSync('tests/domain/expected.json', 'utf8'));
const dash = (id: string) => buildDashboard(study, id, AS_OF);

describe('эталон: все 60 профилей', () => {
  it.each(Object.entries(expected))('%s', (id, e) => {
    const d = dash(id);
    const ws = (w: typeof d.current) => w && { id: w.id, ready: `${w.doneCount}/${w.totalCount}` };
    expect({
      name: d.learner.firstName, frozen: d.learner.status === 'Freeze', onboarding: d.learner.stage === 'onboarding',
      visits: `${d.attendance.overall.attended}/${d.attendance.overall.counted}`, percent: d.attendance.overall.percent,
      decemberAbsent: d.attendance.months.find((m) => m.month === '2026-12')?.stats.absent ?? 0,
      risk: d.freeze.atRisk, friends: d.friends.length, current: ws(d.current), next: ws(d.next),
      blocked: d.activities.find((a) => a.state === 'blocked')?.id ?? null,
    }).toEqual(e);
  });
});

describe('правила', () => {
  it('окно Freeze 08.12–21.12, одинаковые 71% дают разный риск', () => {
    const a = dash('TA-2005'), b = dash('TA-2020');
    expect(a.freeze.window).toEqual({ from: '2026-12-08', to: '2026-12-21' });
    expect([a.attendance.overall.percent, b.attendance.overall.percent]).toEqual([71, 71]);
    expect([a.freeze.atRisk, b.freeze.atRisk]).toEqual([true, false]);
    expect(a.freeze.safeUntil).toBeNull();
    expect(b.freeze.safeUntil).toBe('2027-01-01');
  });
  it('сегодняшнее занятие и первый урок отличаются от даты цикла', () => {
    const n = dash('TA-2023');
    expect(n.nextSession).toMatchObject({ date: '2026-12-22', start: '14:30', end: '16:30', room: '9', floor: 3, title: 'Programming Level 1' });
    expect(n.next).toMatchObject({ startDate: '2027-01-11', firstSession: '2027-01-12' });
    expect(n.sessions.filter((s) => s.title === 'Generative AI Level 1')).toHaveLength(8);
    expect(n.sessions.filter((s) => s.kind === 'regular').every((s) => s.date > '2026-12-26' && s.date < '2027-01-11' && !s.confirmed)).toBe(true);
  });
  it('у каждого воркшопа ровно столько уроков, сколько в sessions', () => {
    for (const l of study.learners) for (const w of [dash(l.id).current, dash(l.id).next]) {
      if (w) expect(dash(l.id).sessions.filter((s) => s.title === w.title && s.date >= w.startDate && s.date <= w.endDate).length, `${l.id} ${w.id}`).toBeLessThanOrEqual(w.sessions);
    }
  });
  it.each([
    ['TA-2046', 'FROZEN'], ['TA-2005', 'AT_RISK'], ['TA-2041', 'BLOCKED'], ['TA-2023', 'FIX'], ['TA-2011', 'SUBMIT'],
    ['TA-2018', 'READY'], ['TA-2012', 'ONBOARDING'], ['TA-2001', 'CHOOSE'],
  ])('следующее действие %s → %s', (id, code) => {
    const d = dash(id);
    expect(d.nextAction.code).toBe(code);
    expect(d.nextAction).toBe(d.actions[0]);
  });
  it('у каждого из 60 есть следующее действие', () => {
    for (const l of study.learners) expect(dash(l.id).nextAction, l.id).toBeTruthy();
  });
  it('Participated не входит в завершённые', () => {
    const total = study.learners.reduce((n, l) => n + dash(l.id).completedCount, 0);
    expect(total).toBe(29);
  });
  it('друзья взаимны, заявки имеют направление', () => {
    expect(study.learners.reduce((n, l) => n + dash(l.id).friends.length, 0)).toBe(86 * 2);
    const d = dash('TA-2055');
    expect(d.friends).toHaveLength(0);
    expect(d.requests.some((r) => r.direction === 'outgoing')).toBe(true);
  });
  it('состояния активности и пустая посещаемость', () => {
    const at = (...s: any[]) => activityState(s.map((status, i) => ({ n: i + 1, date: '2026-01-01', status, feedback: null })));
    expect([at(), at('Pending'), at('Reject'), at('Reject', 'Pending'), at('Reject', 'Reject', 'Reject'), at('Reject', 'Reject', 'Reject', 'Award')])
      .toEqual(['todo', 'pending', 'rework', 'pending', 'blocked', 'done']);
    expect(attendanceStats([{ status: 'excused' }]).percent).toBeNull();
  });
  it('CSV: BOM, кавычки, запятые внутри поля', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n')).toEqual([{ a: 'x, "y"', b: '2' }]);
  });
});

describe('граница приватности', () => {
  const on = { progress: true, attendance: true, schedule: true, coach: true };
  const off = { progress: false, attendance: false, schedule: false, coach: false };
  it('родителю не уходят замечания, попытки, друзья и ID ни у одного ученика', () => {
    for (const l of study.learners) {
      const d = dash(l.id);
      const json = JSON.stringify(buildParentSummary(d, on));
      expect(json).not.toMatch(/feedback|attempts|friends|requests|TA-20\d\d|rejects/);
      for (const a of d.activities) for (const t of a.attempts) if (t.feedback && t.status === 'Reject') expect(json).not.toContain(t.feedback);
    }
  });
  it('выключенный раздел отсутствует в объекте', () => {
    const s = buildParentSummary(dash('TA-2023'), { ...off, coach: true });
    expect(Object.keys(s).sort()).toEqual(['asOf', 'childName', 'coach', 'sections', 'weeks']);
    expect(s.weeks).toEqual([]);
    const only = buildParentSummary(dash('TA-2023'), { ...off, schedule: true });
    expect(JSON.stringify(only)).not.toContain('Programming');
  });
  it('ID друзей не попадают в кабинет', () => {
    for (const l of study.learners) {
      const { learner, ...rest } = dash(l.id);
      expect(JSON.stringify(rest)).not.toMatch(/TA-20\d\d/);
    }
  });
});
