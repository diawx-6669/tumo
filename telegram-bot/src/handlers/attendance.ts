import { btn, footer, lines, pairs, type Screen, type View } from "../bot/screen.js";
import { simulateVisits } from "../calculations/attendance.js";
import type { AttendanceStatus, FreezeRisk } from "../providers/types.js";
import { esc, progressBar } from "../utils/html.js";
import { percentText } from "./home.js";

export const ATTENDANCE_ICON: Record<AttendanceStatus, string> = { present: "✅", late: "🕐", absent: "❌", excused: "📄" };
const PAGE = 8;
export const SIMULATION_OPTIONS = [1, 2, 3, 5];

export const riskLine = (v: View, f: FreezeRisk): string =>
  f.accountStatus === "Freeze" ? v.t.attendance.red : f.atRisk ? v.t.attendance.orange : v.t.attendance.green;

/** month: null — весь период, иначе «2026-12». */
export async function attendanceScreen(v: View, month: string | null): Promise<Screen> {
  const { t } = v;
  const [data, freeze] = await Promise.all([v.p.getAttendance(v.s), v.p.getFreezeRisk(v.s)]);
  const months = Object.keys(data.months).sort();
  const key = month && months.includes(month) ? month : null;
  const stats = key ? data.months[key]! : data.overall;
  const last = data.records.at(-1);
  const total = stats.counted + stats.excused;
  return {
    text: lines(
      key ? t.attendance.titleMonth(t.month(key)) : t.attendance.title, "",
      ...(total === 0 ? [t.attendance.empty] : [
        `<code>${progressBar(stats.visited, stats.counted)}</code> <b>${percentText(v, stats.percent)}</b>`, "",
        t.attendance.visited(stats.visited, stats.counted),
        stats.visited > 0 && t.attendance.split(stats.present, stats.late),
        t.attendance.absent(stats.absent),
        stats.excused > 0 && t.attendance.excused(stats.excused),
      ]),
      !key && data.lastVisit && t.attendance.lastVisit(t.dateDay(data.lastVisit)),
      "", riskLine(v, freeze),
      last && t.attendance.upTo(t.dateShort(freeze.windowEnd)),
    ),
    keyboard: [
      months.map((m) => btn(`${m === key ? "• " : "📅 "}${t.month(m)}`, `a:m:${m}`)),
      [btn(t.attendance.all, "a:all"), btn(t.attendance.history, "a:h:0")],
      [btn(t.attendance.freeze, "a:freeze", freeze.atRisk ? "danger" : undefined), btn(t.attendance.how, "a:how")],
      [btn(t.attendance.simulate, "a:sim")], [btn(t.ask.missTitle, "a:miss:1")],
      footer(t),
    ].filter((r) => r.length > 0),
  };
}

export async function historyScreen(v: View, page: number): Promise<Screen> {
  const { t } = v;
  const records = (await v.p.getAttendance(v.s)).records.toReversed();
  const pages = Math.max(1, Math.ceil(records.length / PAGE));
  const at = Math.max(0, Math.min(pages - 1, page));
  const rows = records.slice(at * PAGE, (at + 1) * PAGE).map((r) =>
    `${ATTENDANCE_ICON[r.status]} <b>${t.dateDay(r.date)}</b> — ${t.attendance.status[r.status]}\n      <i>${esc(r.workshopTitle ?? t.session.kind[r.kind])}</i>`);
  return {
    text: lines(t.attendance.historyTitle, "", rows.length ? rows.join("\n") : t.attendance.empty),
    keyboard: [pager(v, "a:h", at, pages), footer(t, "a:all")].filter((r) => r.length > 0),
  };
}

/** Ряд листания. Одна страница — ряда нет. */
export function pager(v: View, prefix: string, at: number, pages: number) {
  if (pages <= 1) return [];
  return [
    ...(at > 0 ? [btn("‹", `${prefix}:${at - 1}`)] : []),
    btn(v.t.tasks.page(at + 1, pages), "x"),
    ...(at < pages - 1 ? [btn("›", `${prefix}:${at + 1}`)] : []),
  ];
}

export async function freezeScreen(v: View): Promise<Screen> {
  const { t } = v;
  const [f, coach] = await Promise.all([v.p.getFreezeRisk(v.s), v.p.getCoach(v.s)]);
  const a = t.attendance;
  const visits = f.windowRecords.filter((r) => r.status === "present" || r.status === "late").length;
  const name = esc(coach?.name ?? t.profile.noCoach);
  const frozen = f.accountStatus === "Freeze";
  return {
    text: lines(
      a.freezeTitle, "", riskLine(v, f), "",
      a.window(t.dateShort(f.windowStart), t.dateShort(f.windowEnd)),
      ...(f.windowRecords.length
        ? f.windowRecords.map((r) => `${ATTENDANCE_ICON[r.status]} ${t.dateDay(r.date)} — ${a.status[r.status]}`) : [a.windowEmpty]),
      "", frozen ? a.frozenReason : f.atRisk ? a.riskReason : a.okReason(visits),
      frozen ? "\n" + a.frozenAdvice(name) : f.atRisk ? "\n" + a.riskAdvice(name) : null,
      "", a.seventy,
    ),
    keyboard: [
      ...(f.atRisk ? [[btn(t.recovery.questionTitle.replace(/<\/?b>/g, ""), "a:ask", "primary")]] : []),
      footer(t, "a:all"),
    ],
  };
}

export async function howScreen(v: View): Promise<Screen> {
  const { overall: o } = await v.p.getAttendance(v.s);
  const a = v.t.attendance;
  const formula = o.percent === null ? a.noData : `(${o.present} + ${o.late}) ÷ (${o.present} + ${o.late} + ${o.absent}) × 100% = ${o.percent}%`;
  return { text: lines(a.howText, "", a.howYours(formula)), keyboard: [footer(v.t, "a:all")] };
}

export async function simulateScreen(v: View, extra: number | null): Promise<Screen> {
  const { overall } = await v.p.getAttendance(v.s);
  const a = v.t.attendance;
  const result = extra === null ? null : simulateVisits(overall, extra);
  return {
    text: lines(
      a.simTitle, "",
      a.simNow(percentText(v, overall.percent), overall.visited, overall.counted),
      result
        ? lines(a.simThen(extra!, result.percent, result.visited, result.counted), "", `<code>${progressBar(result.visited, result.counted)}</code>`,
          overall.percent === null ? null : a.simDelta(result.percent - overall.percent))
        : `\n${a.simPick}`,
      "", a.simNote,
    ),
    keyboard: [...pairs(SIMULATION_OPTIONS.map((n) => btn(n === extra ? `• ${n} •` : `+${n}`, `a:sim:${n}`)), 4), footer(v.t, "a:all")],
  };
}

export async function simulateAbsence(v: View, n: number): Promise<Screen> {
  const {overall: a} = await v.p.getAttendance(v.s);
  const total = a.counted + n;
  const after = Math.round(100 * a.visited / total);
  const t = v.t;
  return {
    text: lines(t.ask.missTitle, "", t.attendance.simNow(percentText(v,a.percent),a.visited,a.counted),
      t.ask.afterMiss(n, after, a.visited, total), "", t.attendance.simNote),
    keyboard: [SIMULATION_OPTIONS.map(k=>btn("−"+k,"a:miss:"+k)),[btn(t.attendance.simulate,"a:sim")],footer(t,"a:all")],
  };
}
