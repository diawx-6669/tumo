import { expect, it } from 'vitest';
import { buildReminder } from '../client/reminder';

it('напоминание родителю: каждое воскресенье в 18:00, до конца срока ссылки', () => {
  const s = buildReminder('http://x/family#abc', '2027-01-24T10:00:00.000Z', 'ru', new Date(2026, 11, 25, 12));
  expect(s).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270124T100000Z');
  expect(s).toContain('URL:http://x/family#abc');
  const start = /DTSTART:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/.exec(s)!.slice(1).map(Number);
  const d = new Date(Date.UTC(start[0]!, start[1]! - 1, start[2], start[3], start[4]));
  expect([d.getDay(), d.getHours(), d.getDate()]).toEqual([0, 18, 27]);
});
