import { btn, lines, quote, type Button, type View } from "../bot/screen.js";
import { addDays, mondayOf } from "../calculations/dates.js";
import type { Activity, Attempt, Session } from "../providers/types.js";
import { sessionCard } from "../handlers/home.js";
import { icon } from "../bot/screen.js";
import { esc } from "../utils/html.js";

export const CATEGORIES = ["today", "hour", "freeze", "feedback", "award", "prerequisites", "weekly"] as const;
export type Category = (typeof CATEGORIES)[number];
export const isCategory = (x: string): x is Category => (CATEGORIES as readonly string[]).includes(x);

export interface Notification { text: string; button: Button }

export const todayMessage = (v: View, s: Session): Notification => ({
  text: lines(v.t.notify.today, `📅 ${v.t.dateFull(s.date)}`, sessionCard(v, s)), button: btn(v.t.buttons.openMap, "g:mine"),
});
export const hourMessage = (v: View, s: Session, minutes: number): Notification => ({
  text: lines(v.t.notify.hour(minutes), sessionCard(v, s)), button: btn(v.t.buttons.openMap, "g:mine"),
});
export const attemptMessage = (v: View, a: Activity, x: Attempt): Notification => x.status === "Award"
  ? { text: lines(v.t.notify.award(esc(a.title)), `${icon(a.skill)} ${esc(v.t.skill(a.skill))} · ${v.t.dateShort(x.date)}`, x.feedback && quote(esc(x.feedback))), button: btn(v.t.step.actions.open, `t:o:${a.id}:d0`) }
  : { text: lines(v.t.notify.feedback(esc(a.title)), `${icon(a.skill)} ${esc(v.t.skill(a.skill))} · ${v.t.dateShort(x.date)}`, quote(esc(x.feedback))), button: btn(v.t.tasks.fix, `t:f:${a.id}:r0`, "primary") };

export async function freezeMessage(v: View): Promise<Notification | null> {
  const f = await v.p.getFreezeRisk(v.s);
  if (!f.atRisk) return null;
  const coach = esc((await v.p.getCoach(v.s))?.name ?? v.t.profile.noCoach);
  const frozen = f.accountStatus === "Freeze";
  return {
    text: lines(frozen ? v.t.notify.frozen : v.t.notify.freeze, "", frozen ? v.t.attendance.frozenReason : v.t.attendance.riskReason, "",
      frozen ? v.t.attendance.frozenAdvice(coach) : v.t.attendance.riskAdvice(coach)),
    button: btn(v.t.attendance.freeze, "a:freeze", "danger"),
  };
}

export async function prerequisitesMessage(v: View): Promise<(Notification & { key: string }) | null> {
  const next = await v.p.getPrerequisites(v.s, "next");
  const left = next?.activities.filter((a) => a.state !== "done") ?? [];
  if (!next || !left.length) return null;
  return {
    text: lines(v.t.notify.prerequisites(esc(next.workshop.title)), "", ...left.map((a) => `${v.t.tasks.state[a.state].split(" ")[0]} ${esc(a.title)}`), "",
      v.t.workshops.first(v.t.dateDay(next.workshop.firstSession))),
    button: btn(v.t.tasks.required, "t:l:q:0", "primary"),
    key: `${next.workshop.id}:${left.map((a) => a.id).join(",")}`,
  };
}

export async function weeklyMessage(v: View, monday: string): Promise<Notification> {
  const sunday = addDays(monday, 6);
  const inWeek = (d: string) => d >= monday && d <= sunday;
  const [attendance, activities, next] = await Promise.all([v.p.getAttendance(v.s), v.p.getActivities(v.s), v.p.getNextSession(v.s)]);
  const records = attendance.records.filter((r) => inWeek(r.date) && r.status !== "excused");
  const visited = records.filter((r) => r.status !== "absent").length;
  // Активность считается один раз — по дате первого Award.
  const awards = activities.filter((a) => { const first = a.attempts.find((x) => x.status === "Award"); return first && inWeek(first.date); });
  return {
    text: lines(v.t.notify.weekly(v.t.dateShort(monday), v.t.dateShort(sunday)), "", v.t.notify.weekVisits(visited, records.length),
      v.t.notify.weekAwards(awards.length), ...awards.map((a) => `      ${icon(a.skill)} ${esc(a.title)}`),
      next?.confirmed && v.t.notify.weekNext(`${v.t.dateDay(next.date)}, ${next.startTime}`)),
    button: btn(v.t.schedule.week, "s:w:0"),
  };
}

/** Пример на настоящих данных ученика. null — подходящего события у него нет. */
export async function previewMessage(v: View, category: Category): Promise<Notification | null> {
  const today = await v.p.getAcademicToday(v.s);
  switch (category) {
    case "today": case "hour": {
      const s = await v.p.getNextSession(v.s);
      return s?.confirmed ? (category === "today" ? todayMessage(v, s) : hourMessage(v, s, 60)) : null;
    }
    case "freeze": return freezeMessage(v);
    case "prerequisites": return prerequisitesMessage(v);
    case "weekly": return weeklyMessage(v, addDays(mondayOf(today), -7));
    case "feedback": case "award": {
      const wanted = category === "award" ? "Award" : "Reject";
      let best: { a: Activity; x: Attempt } | null = null;
      for (const a of await v.p.getActivities(v.s)) {
        for (const x of a.attempts) if (x.status === wanted && x.feedback && (!best || x.date > best.x.date)) best = { a, x };
      }
      return best && attemptMessage(v, best.a, best.x);
    }
  }
}
