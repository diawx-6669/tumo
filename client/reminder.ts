import type { Language } from '@shared/contracts';
import { makeT } from './i18n';

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');

/**
 * Сводка раз в неделю без почтового сервера: файл для календаря родителя.
 * По воскресеньям в 18:00 календарь напоминает и открывает личную ссылку. После срока ссылки напоминания прекращаются.
 */
export function buildReminder(url: string, expiresAt: string, lang: Language, now = new Date()): string {
  const t = makeT(lang);
  const first = new Date(now);
  first.setDate(first.getDate() + ((7 - first.getDay()) % 7));
  first.setHours(18, 0, 0, 0);
  if (first <= now) first.setDate(first.getDate() + 7);
  const title = t('TUMO: сводка за неделю', 'TUMO: апталық қорытынды');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TUMO Qadam//RU', 'BEGIN:VEVENT', `UID:${stamp(first)}-family@tumo-qadam`, `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(first)}`, `DTEND:${stamp(new Date(first.getTime() + 15 * 60_000))}`, `RRULE:FREQ=WEEKLY;UNTIL=${stamp(new Date(expiresAt))}`,
    `SUMMARY:${title}`, `URL:${url}`, `DESCRIPTION:${title}: ${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
