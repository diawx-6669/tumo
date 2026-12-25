import { DateTime } from "luxon";
import type { ISODate } from "../providers/types.js";

const DAY_NUMBERS: Record<string, number> = { "Пн": 1, "Вт": 2, "Ср": 3, "Чт": 4, "Пт": 5, "Сб": 6, "Вс": 7 };

// Учебные даты — календарные, без времени. UTC исключает сдвиг дня.
const parse = (date: ISODate) => DateTime.fromISO(date, { zone: "utc" });

export function parseDays(value: string): number[] {
  return value.split(",").map((part) => {
    const day = DAY_NUMBERS[part.trim()];
    if (!day) throw new Error(`Неизвестный день недели: ${part}`);
    return day;
  });
}

export const weekday = (date: ISODate): number => parse(date).weekday;
export const addDays = (date: ISODate, days: number): ISODate => parse(date).plus({ days }).toISODate()!;
export const mondayOf = (date: ISODate): ISODate => addDays(date, 1 - weekday(date));
export const daysBetween = (from: ISODate, to: ISODate): number =>
  Math.round(parse(to).diff(parse(from), "days").days);
export const dateParts = (date: ISODate) => {
  const d = parse(date);
  return { day: d.day, month: d.month, year: d.year, weekday: d.weekday };
};

/** Все даты диапазона, попадающие на нужные дни недели (границы включены). */
export function datesOnDays(from: ISODate, to: ISODate, days: number[]): ISODate[] {
  const result: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (days.includes(weekday(d))) result.push(d);
  return result;
}
