import { btn, footer, lines, type Screen, type View } from "../bot/screen.js";
import { addDays, mondayOf, daysBetween } from "../calculations/dates.js";
import type { Session } from "../providers/types.js";
import { esc } from "../utils/html.js";
import { sessionCard, sessionTitle } from "./home.js";
import { ATTENDANCE_ICON } from "./attendance.js";

export async function sessionDetails(v: View, s: Session): Promise<string> {
  const { t } = v;
  const room = await v.p.getRoom(s.roomId);
  return lines(
    `🗓 <b>${t.dateFull(s.date)}</b>`,
    sessionCard(v, s),
    t.session.format(t.session.kind[s.kind]),
    s.workshop && t.session.leader(esc(s.workshop.leader)),
    room && `🚶 ${esc(t.howToGet(room.id, room.howToGet))}`,
    s.kind === "self-learning" && `🪑 ${t.session.freeSeat}`,
    s.kind === "onboarding" && `ℹ️ ${t.session.onboardingPlace}`,
    !s.confirmed && `🔴 ${t.session.unconfirmed}`,
  );
}

const nav = (v: View, current: "today" | "next" | "week") => {
  const t = v.t.schedule;
  const row1 = [btn(t.today, "s:today"), btn(t.next, "s:next")];
  const row2 = [btn(t.week, "s:w:0"), btn(t.where, "g:mine")];
  const hide = { today: "s:today", next: "s:next", week: "s:w:0" }[current];
  return [row1, row2].map((r) => r.filter((b) => !("callback_data" in b && b.callback_data === hide)));
};

export async function scheduleScreen(v: View): Promise<Screen> {
  const { t } = v;
  const [profile, next] = await Promise.all([v.p.getProfile(v.s), v.p.getNextSession(v.s)]);
  return {
    text: lines(
      t.schedule.title, "", t.schedule.pair(t.days(profile.pairDays), profile.pairTime.replace("-", "–")), "",
      ...(next ? [t.schedule.nextIs(t.dateDay(next.date)), sessionCard(v, next), !next.confirmed && `🔴 ${t.session.unconfirmed}`] : [t.schedule.none]),
    ),
    keyboard: [
      [btn(t.schedule.today, "s:today"), btn(t.schedule.next, "s:next")],
      [btn(t.schedule.week, "s:w:0"), btn(t.schedule.where, "g:mine")],
      footer(t),
    ],
  };
}

export async function todayScreen(v: View): Promise<Screen> {
  const { t } = v;
  const today = await v.p.getAcademicToday(v.s);
  const [session] = await v.p.getSchedule(v.s, today, today);
  const next = await v.p.getNextSession(v.s);
  return {
    text: session
      ? lines(t.schedule.todayTitle(t.dateFull(today)), "", await sessionDetails(v, session))
      : lines(t.schedule.todayTitle(t.dateFull(today)), "", t.schedule.noToday, "",
        next ? lines(t.schedule.nextIs(t.dateDay(next.date)), sessionCard(v, next)) : t.schedule.none),
    keyboard: [...nav(v, "today"), footer(t)],
  };
}

export async function nextSessionScreen(v: View): Promise<Screen> {
  const { t } = v;
  const session = await v.p.getNextSession(v.s);
  const w = session?.workshop;
  const firstNote = w && session.date === w.firstSession && w.startDate !== w.firstSession
    ? "\n" + t.schedule.cycleStart(t.dateShort(w.startDate), t.dateDay(w.firstSession)) : null;
  return {
    text: session ? lines(t.schedule.nextTitle, "", await sessionDetails(v, session), firstNote) : lines(t.schedule.nextTitle, "", t.schedule.none),
    keyboard: [...nav(v, "next"), footer(t)],
  };
}

export async function weekScreen(v: View, offset: number): Promise<Screen> {
  const { t, p, s } = v;
  const [profile, current, next, attendance] = await Promise.all([
    p.getProfile(s), p.getCurrentWorkshop(s), p.getNextWorkshop(s), p.getAttendance(s),
  ]);
  const today = profile.academicToday;
  const thisMonday = mondayOf(today);
  const weeks = (date: string) => Math.round(daysBetween(thisMonday, mondayOf(date)) / 7);
  const min = Math.min(0, weeks(attendance.records[0]?.date ?? today));
  const max = Math.max(1, ...[current, next].map((w) => (w ? weeks(w.endDate) : 0)));
  const at = Math.max(min, Math.min(max, offset));
  const monday = addDays(thisMonday, at * 7);
  const sunday = addDays(monday, 6);
  const sessions = await p.getSchedule(s, monday, sunday);

  const blocks = sessions.map((x) => lines(
    `${x.attendance ? ATTENDANCE_ICON[x.attendance] : x.date === today ? "👉" : "▫️"} <b>${t.dateFull(x.date)}</b>` +
      (x.date === today ? ` · ${t.schedule.todayMark}` : x.attendance ? ` · ${t.attendance.status[x.attendance]}` : ""),
    `      ${sessionTitle(v, x)}`,
    `      ${x.startTime}–${x.endTime} · ${t.place(x.roomId, x.floor)}`,
  ));
  const first = next && sessions.some((x) => x.date === next.firstSession) && next.startDate !== next.firstSession
    ? "\nℹ️ " + t.schedule.cycleStart(t.dateShort(next.startDate), t.dateDay(next.firstSession)) : null;
  const row = [
    at > min && btn(t.schedule.prevWeek, `s:w:${at - 1}`),
    at !== 0 && btn(t.schedule.thisWeek, "s:w:0"),
    at < max && btn(t.schedule.nextWeek, `s:w:${at + 1}`),
  ].filter((b) => b !== false);
  return {
    text: lines(
      t.schedule.weekTitle(t.dateShort(monday), t.dateShort(sunday)), "",
      blocks.length ? blocks.join("\n\n") : lines(t.schedule.weekEmpty, "", `<i>${t.schedule.weekGap}</i>`),
      first,
      sessions.some((x) => !x.confirmed) && `\n🔴 ${t.session.unconfirmed}`,
    ),
    keyboard: [row, ...nav(v, "week"), footer(t)].filter((r) => r.length > 0),
  };
}
