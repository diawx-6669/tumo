import type { Attendance, AttendanceRecord, AttendanceStats, FreezeRisk, ISODate } from "../providers/types.js";
import { addDays } from "./dates.js";

/** (present + late) / (present + late + absent) × 100. excused исключён полностью. */
export function attendanceStats(records: Pick<AttendanceRecord, "status">[]): AttendanceStats {
  const count = (status: string) => records.filter((r) => r.status === status).length;
  const present = count("present"), late = count("late"), absent = count("absent"), excused = count("excused");
  const visited = present + late;
  const counted = visited + absent;
  return { present, late, absent, excused, visited, counted, percent: percent(visited, counted) };
}

export function percent(visited: number, counted: number): number | null {
  return counted === 0 ? null : Math.round((100 * visited) / counted);
}

export function buildAttendance(records: AttendanceRecord[]): Attendance {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const months: Record<string, AttendanceStats> = {};
  for (const month of new Set(sorted.map((r) => r.date.slice(0, 7)))) {
    months[month] = attendanceStats(sorted.filter((r) => r.date.startsWith(month)));
  }
  return {
    overall: attendanceStats(sorted),
    months,
    records: sorted,
    lastVisit: sorted.findLast((r) => r.status === "present" || r.status === "late")?.date ?? null,
  };
}

/** Контрольное окно — 14 дней до учебного «сегодня»: для 22.12 это 08.12–21.12 включительно. */
export function freezeWindow(today: ISODate): { start: ISODate; end: ISODate } {
  return { start: addDays(today, -14), end: addDays(today, -1) };
}

export function buildFreezeRisk(
  accountStatus: "Active" | "Freeze", records: AttendanceRecord[], today: ISODate,
): FreezeRisk {
  const { start, end } = freezeWindow(today);
  const windowRecords = records.filter((r) => r.date >= start && r.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const visited = windowRecords.some((r) => r.status === "present" || r.status === "late");
  return { accountStatus, atRisk: accountStatus === "Freeze" || !visited, windowStart: start, windowEnd: end, windowRecords };
}

/** Симуляция: что будет, если посетить ещё n занятий. Настоящие данные не меняются. */
export function simulateVisits(stats: AttendanceStats, extra: number) {
  const visited = stats.visited + extra;
  const counted = stats.counted + extra;
  return { visited, counted, percent: percent(visited, counted)! };
}
