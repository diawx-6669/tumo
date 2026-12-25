import { describe, expect, it } from 'vitest';
import { buildTour } from '../../client/next/Tour';
import { dash, LANGS, STUDENTS } from '../life/all';

describe('экскурсия', () => {
  it('семь разделов, у всех 60 настоящие данные на двух языках', () => {
    for (const id of STUDENTS) for (const lang of LANGS) {
      const d = dash(id), stops = buildTour(d, lang);
      expect(new Set(stops.map((s) => s.to.screen)).size).toBe(7);
      expect(stops[1]!.text).toContain(String(d.activities.filter((a) => a.state === 'done').length));
      expect(stops[2]!.text).toContain(d.nextSession!.start);
      expect(stops[4]!.text).toContain(`${d.attendance.overall.percent}%`);
      expect(stops[6]!.text).toContain(d.learner.coach);
      for (const s of stops) expect(`${s.title} ${s.text}`).not.toMatch(/undefined|null|NaN/);
    }
  });
  it('без занятий и отметок не выдумывает', () => {
    const d = dash('TA-2023');
    const text = buildTour({ ...d, nextSession: null, attendance: { ...d.attendance, overall: { ...d.attendance.overall, percent: null } } }, 'ru').map((s) => s.text).join(' ');
    expect(text).toContain('Ближайших занятий в данных нет');
    expect(text).toContain('Отметок в журнале пока нет');
  });
});
