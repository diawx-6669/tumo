import type { ISODate, Session, Workshop } from "../providers/types.js";
import { datesOnDays } from "./dates.js";

export const SELF_LEARNING_ROOM = "SL";
export const SELF_LEARNING_FLOOR = 3;

export interface ScheduleInput {
  stage: "Self-learning" | "Онбординг";
  accountStatus: "Active" | "Freeze";
  pairDays: number[];
  pairTime: string;
  current: Workshop | null;
  next: Workshop | null;
  /** Границы всех циклов. */
  cycleRanges: { start: ISODate; end: ISODate }[];
  today: ISODate;
}

const splitTime = (time: string): [string, string] => {
  const [start = "", end = ""] = time.split("-");
  return [start, end];
};

/**
 * Будущие занятия (с учебного «сегодня») строим из дат воркшопа и дней недели. Прошлое — в журнале.
 * Внутри цикла без записи на воркшоп — обычная пара самообучения, как на сайте.
 * В перерывах между циклами формат данными не подтверждён, поэтому занятий не показываем.
 */
export function buildSchedule(input: ScheduleInput, from: ISODate, to: ISODate): Session[] {
  const { current, next, today } = input;
  const confirmed = input.accountStatus !== "Freeze";
  const [pairStart, pairEnd] = splitTime(input.pairTime);
  const sessions = new Map<ISODate, Session>();

  const workshopSession = (date: ISODate, w: Workshop): Session => {
    const [startTime, endTime] = splitTime(w.time);
    return { date, startTime, endTime, kind: "workshop", workshop: w, roomId: w.room, floor: w.floor, attendance: null, confirmed };
  };
  const pairSession = (date: ISODate): Session => ({
    date, startTime: pairStart, endTime: pairEnd,
    kind: input.stage === "Онбординг" ? "onboarding" : "self-learning",
    workshop: null, roomId: SELF_LEARNING_ROOM, floor: SELF_LEARNING_FLOOR, attendance: null, confirmed,
  });

  for (const cycle of input.cycleRanges) {
    for (const date of datesOnDays(cycle.start, cycle.end, input.pairDays)) {
      if (date >= today) sessions.set(date, pairSession(date));
    }
  }
  for (const w of [current, next]) {
    if (!w) continue;
    for (const date of datesOnDays(w.startDate, w.endDate, w.days)) {
      if (date >= today) sessions.set(date, workshopSession(date, w));
    }
  }
  return [...sessions.values()].filter((s) => s.date >= from && s.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));
}
