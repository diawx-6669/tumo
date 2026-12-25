import type { Language } from '@shared/contracts';
import { makeT } from '../i18n';

/**
 * Сводка раз в неделю без почтового сервера: файл для календаря родителя.
 * Каждое воскресенье в 18:00 календарь сам напоминает и открывает личную ссылку. После срока ссылки напоминания прекращаются.
 */
export function buildReminder(childName: string, url: string, expiresAt: string, lang: Language, now = new Date()): string {
  const t = makeT(lang);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const first = new Date(now);
  first.setDate(first.getDate() + ((7 - first.getDay()) % 7));
  first.setHours(18, 0, 0, 0);
  if (first <= now) first.setDate(first.getDate() + 7);
  const end = new Date(first.getTime() + 15 * 60_000);
  const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TUMO Qadam//RU', 'BEGIN:VEVENT', `UID:${stamp(first)}-family@tumo-qadam`, `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(first)}`, `DTEND:${stamp(end)}`, `RRULE:FREQ=WEEKLY;UNTIL=${stamp(new Date(expiresAt))}`,
    `SUMMARY:${esc(t(`TUMO: неделя, ${childName}`, `TUMO: апта, ${childName}`))}`, `URL:${url}`, `DESCRIPTION:${esc(t('Сводка за неделю', 'Апталық қорытынды'))}: ${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:TUMO', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export function weeklyReminder(childName: string, expiresAt: string, lang: Language) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildReminder(childName, location.href, expiresAt, lang)], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'tumo-qadam-week.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
