import type { IsoDate, Weekday } from '../../shared/contracts';

const utc = (d: IsoDate) => new Date(`${d}T00:00:00Z`);
export const addDays = (d: IsoDate, n: number): IsoDate => {
  const t = utc(d);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const weekdayOf = (d: IsoDate): Weekday => (((utc(d).getUTCDay() + 6) % 7) + 1) as Weekday;
export const mondayOf = (d: IsoDate): IsoDate => addDays(d, 1 - weekdayOf(d));

/** Даты от from до to включительно, попадающие на указанные дни недели */
export const datesOn = (from: IsoDate, to: IsoDate, days: Weekday[]): IsoDate[] => {
  const out: IsoDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (days.includes(weekdayOf(d))) out.push(d);
  return out;
};
