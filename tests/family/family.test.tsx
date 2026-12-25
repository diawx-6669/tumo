import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildReminder } from '../../client/family/reminder';
import { ParentView } from '../../client/family/ParentView';
import { AS_OF, loadData } from '../../server/data';
import { buildDashboard, buildParentSummary } from '../../server/domain';

const { study } = loadData('data');
const on = { progress: true, attendance: true, schedule: true, coach: true };
const html = (id: string, sections = on, lang: 'ru' | 'kk' = 'ru') => renderToStaticMarkup(<ParentView s={buildParentSummary(buildDashboard(study, id, AS_OF), sections)} lang={lang} />);

describe('страница родителя', () => {
  it('рисуется для всех 60 учеников на двух языках без пустых значений', () => {
    for (const l of study.learners) for (const lang of ['ru', 'kk'] as const) {
      const h = html(l.id, on, lang);
      expect(h, l.id).toContain(l.firstName);
      expect(h, l.id).not.toMatch(/undefined|NaN|null|\[object/);
    }
  });
  it('закрытый раздел не оставляет следов', () => {
    const h = html('TA-2023', { ...on, attendance: false, coach: false });
    expect(h).toContain('Сдано 2 из 3');
    expect(h).not.toMatch(/86%|Посещаем|Freeze|Аружан|скрыт/i);
  });
  it('нет текста замечаний и числа попыток', () => expect(html('TA-2023')).not.toMatch(/чужие фото|Reject|попыт/i));
  it('онбординг: честно про Path', () => expect(html('TA-2012')).toContain('решает коуч'));
  it('fixtures совпадают с расчётом', () => expect(JSON.parse(readFileSync('fixtures/TA-2023.parent.json', 'utf8'))).toEqual(buildParentSummary(buildDashboard(study, 'TA-2023', AS_OF), on)));
});

it('напоминание: каждое воскресенье, до конца срока ссылки', () => {
  const s = buildReminder('Нуржан', 'http://x/family#abc', '2027-01-24T10:00:00.000Z', 'ru', new Date(2026, 11, 25, 12));
  expect(s).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270124T100000Z');
  const start = /DTSTART:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/.exec(s)!.slice(1).map(Number);
  const d = new Date(Date.UTC(start[0]!, start[1]! - 1, start[2], start[3], start[4]));
  expect([d.getDay(), d.getHours(), d.getDate()]).toEqual([0, 18, 27]);
});
