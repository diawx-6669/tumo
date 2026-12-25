import type { Dashboard, Room } from '../shared/contracts';

const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
/** Астана UTC+5 без перехода на летнее время */
const utc = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString().replace(/[-:]|\.\d{3}/g, '');
/** RFC 5545: строка не длиннее 75 байт, продолжение с пробела */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ''; }
    cur += ch;
  }
  return [...out, cur].join('\r\n ');
};

/** Только подтверждённые занятия с сегодняшнего дня */
export function buildCalendar(d: Dashboard, rooms: Room[], now: number): string {
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const events = d.sessions.filter((s) => s.date >= d.asOf && s.confirmed).flatMap((s) => {
    const room = rooms.find((r) => r.id === s.room);
    const place = s.kind === 'workshop' ? `Workshop room ${s.room}` : 'Зона SL';
    return [
      'BEGIN:VEVENT', `UID:${s.date}-${s.start.replace(':', '')}@tumo-qadam`, `DTSTAMP:${stamp}`, `DTSTART:${utc(s.date, s.start)}`, `DTEND:${utc(s.date, s.end)}`,
      `SUMMARY:${esc(`TUMO: ${s.title ?? (s.kind === 'onboarding' ? 'Онбординг' : 'Самообучение')}`)}`,
      `LOCATION:${esc(`${place}, ${s.floor} этаж, TUMO Astana`)}`, `DESCRIPTION:${esc(room?.howToGet ?? '')}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:TUMO', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TUMO Qadam//RU', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:TUMO Qadam', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
