import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ShareSections } from '../../shared/contracts';
import { CoachMessage } from '../../client/life';
import { MessageForm, ParentAbsence } from '../../client/life/CoachMessage';
import { absenceText, disputeText, journal, parentAbsenceText, upcoming, upcomingForParent } from '../../client/life/message';
import { attendanceLabel, fmtDay } from '../../client/i18n';
import { buildParentSummary } from '../../server/domain';
import { clean, dash, LANGS, STUDENTS } from './all';

const all: ShareSections = { progress: true, attendance: true, schedule: true, coach: true };
const EMPTY = /undefined|null|NaN|: ?(\n|$)\n/;

describe('написать коучу', () => {
  it.each(STUDENTS)('%s: все сообщения на двух языках', (id) => {
    const d = dash(id), coach = d.learner.coach, name = `${d.learner.firstName} ${d.learner.lastName}`;
    for (const lang of LANGS) {
      const log = journal(d.attendance.records, lang), soon = upcoming(d, lang);
      expect(log).toHaveLength(d.attendance.records.length);
      expect(soon.length).toBeGreaterThan(0);
      const dispute = disputeText({ coach, lessons: log, words: 'мои слова', lang, name });
      for (const r of d.attendance.records) expect(dispute).toMatch(new RegExp(`${fmtDay(r.date, lang)}.*: ${attendanceLabel(r.status, lang)}`));
      const absence = absenceText({ coach, lessons: soon, words: 'мои слова', lang, name });
      for (const s of soon) expect(s.key >= d.asOf).toBe(true);
      const summary = buildParentSummary(d, all);
      const parent = parentAbsenceText({ coach, lessons: upcomingForParent(summary.schedule!, lang), words: 'мои слова', lang, child: summary.childName });
      expect(parent).not.toContain(d.learner.lastName);
      for (const s of [dispute, absence, parent]) { expect(s).toContain(coach); expect(s).toContain('мои слова'); expect(s).not.toMatch(EMPTY); }
      for (const s of [dispute, absence]) expect(s).toContain(name);
      expect(clean(renderToStaticMarkup(<CoachMessage dashboard={d} language={lang} />))).not.toMatch(/undefined|null/);
    }
  });
  it('без причины строки «Причина» нет', () => {
    const d = dash('TA-2023'), lessons = upcoming(d, 'ru').slice(0, 1);
    const s = absenceText({ coach: d.learner.coach, lessons, words: '  ', lang: 'ru', name: 'Х' });
    expect(s).not.toContain('Причина');
    expect(s).toContain('вторник, 22 декабря, 14:30–16:30, Programming Level 1');
  });
  it('форма говорит, что ничего не отправляет и решает центр', () => {
    const lessons = upcoming(dash('TA-2023'), 'ru');
    for (const parent of [false, true]) {
      const out = renderToStaticMarkup(<MessageForm kind="absence" parent={parent} language="ru" lessons={lessons} build={(l) => l.map((x) => x.text).join()} />);
      expect(out).toContain('Приложение ничего не отправляет');
      expect(out).toContain('решает центр');
      expect(out).not.toMatch(/>Отправить/);
    }
    expect(renderToStaticMarkup(<MessageForm kind="absence" language="ru" lessons={[]} build={() => ''} />)).toContain('Ближайших занятий в расписании нет');
  });
  it('родитель видит кнопку, только если открыты и расписание, и коуч', () => {
    const d = dash('TA-2023');
    for (let n = 0; n < 16; n++) {
      const set = { progress: !!(n & 1), attendance: !!(n & 2), schedule: !!(n & 4), coach: !!(n & 8) };
      const out = renderToStaticMarkup(<ParentAbsence summary={buildParentSummary(d, set)} language="ru" />);
      expect(out !== '', JSON.stringify(set)).toBe(set.schedule && set.coach);
    }
  });
});
