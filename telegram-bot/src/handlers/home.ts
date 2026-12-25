import { btn, footer, icon, lines, pairs, quote, type Button, type Screen, type View } from "../bot/screen.js";
import type { NextStep, Session } from "../providers/types.js";
import { esc } from "../utils/html.js";

export const percentText = (v: View, percent: number | null) => (percent === null ? v.t.attendance.noData : `${percent}%`);

export function sessionTitle(v: View, s: Session): string {
  return s.workshop ? `${icon(s.workshop.skill)} <b>${esc(s.workshop.title)}</b>` : `📖 <b>${v.t.session.kind[s.kind]}</b>`;
}

export const sessionCard = (v: View, s: Session): string =>
  quote(sessionTitle(v, s), `🕐 ${s.startTime}–${s.endTime}`, `📍 ${v.t.place(s.roomId, s.floor)}`);

export async function stepText(v: View, step: NextStep): Promise<string> {
  const t = v.t.step;
  const coach = async () => esc((await v.p.getCoach(v.s))?.name ?? v.t.profile.noCoach);
  const activity = esc(step.activity?.title ?? "");
  const workshop = step.workshop ? esc(step.workshop.title) : null;
  switch (step.kind) {
    case "frozen": return t.frozen(await coach());
    case "freeze-risk": return t["freeze-risk"](await coach());
    case "locked": return t.locked(activity);
    case "rejected": {
      const left = step.prerequisites ? step.prerequisites.total - step.prerequisites.done : 0;
      // «Чтобы завершить подготовку» пишем, только если это последнее незакрытое требование.
      return workshop && left > 1 ? t.rejectedMore(activity, workshop) : t.rejected(activity, workshop);
    }
    case "prerequisite": return t.prerequisite(activity, workshop!);
    case "pending": return t.pending(activity);
    case "prepare": return t.prepare(workshop!, v.t.dateDay(step.workshop!.firstSession));
    case "session": {
      const s = step.session!;
      return t.session(s.workshop ? esc(s.workshop.title) : v.t.session.kind[s.kind], `${v.t.dateDay(s.date)}, ${s.startTime}`);
    }
    case "none": return t.none;
  }
}

export function stepAction(v: View, step: NextStep): Button {
  const a = v.t.step.actions;
  const id = step.activity?.id;
  switch (step.kind) {
    case "frozen": case "freeze-risk": return btn(a.check, "a:freeze", "danger");
    case "locked": return btn(a.ask, `t:q:${id}:s0`, "primary");
    case "rejected": return btn(a.fix, `t:f:${id}:s0`, "primary");
    case "prerequisite": case "pending": return btn(a.open, `t:o:${id}:s0`, "primary");
    case "prepare": case "session": return btn(a.go, step.kind === "session" ? "g:mine" : `g:r:${step.workshop!.room}`, "primary");
    case "none": return btn(a.options, "w:options", "primary");
  }
}

export async function homeScreen(v: View): Promise<Screen> {
  const { t, p, s } = v;
  const [profile, attendance, freeze, session, next, { step }] = await Promise.all([
    p.getProfile(s), p.getAttendance(s), p.getFreezeRisk(s), p.getNextSession(s), p.getPrerequisites(s, "next"), p.getRecommendations(s),
  ]);
  const today = profile.academicToday;
  const sessionBlock = !session ? t.home.noSession
    : !session.confirmed ? t.home.usualPair(t.days(profile.pairDays), profile.pairTime.replace("-", "–"))
      : lines(`<b>${session.date === today ? t.home.today : t.home.nextSession(t.dateDay(session.date))}</b>`, sessionCard(v, session));
  const text = lines(
    t.home.hello(esc(profile.firstName)), `📅 ${t.dateFull(today)}`, "",
    freeze.accountStatus === "Freeze" ? t.home.frozen + "\n" : freeze.atRisk ? t.home.risk + "\n" : null,
    sessionBlock, "",
    t.home.attendance(percentText(v, attendance.overall.percent)),
    next ? t.home.next(esc(next.workshop.title), next.done, next.total)
      : profile.stage === "Онбординг" ? t.home.onboarding : t.home.noNext,
    "", t.home.step, await stepText(v, step),
  );
  const b = t.buttons;
  return {
    text,
    keyboard: [
      [stepAction(v, step)],
      [btn(b.schedule, "s"), btn(b.map, "g")],
      [btn(b.more, "more")],
    ],
  };
}

/** Всё остальное: на главной остаётся одно действие, расписание и карта. */
export async function moreScreen(v: View): Promise<Screen> {
  const b = v.t.buttons;
  return {
    text: v.t.home.more,
    keyboard: [
      ...pairs([
        btn(b.step, "n"), btn(b.tasks, "t"), btn(b.attendance, "a:all"), btn(b.workshops, "w"), btn(b.ask, "q"), btn(b.profile, "p"),
        btn(b.notifications, "o"), btn(b.settings, "c"),
      ]),
      footer(v.t),
    ],
  };
}

export async function stepScreen(v: View): Promise<Screen> {
  const { step } = await v.p.getRecommendations(v.s);
  return {
    text: lines(v.t.step.title, "", quote(await stepText(v, step))),
    keyboard: [[stepAction(v, step)], [btn(v.t.buttons.why, "n:why")], ...(step.prerequisites && step.prerequisites.done < step.prerequisites.total && step.workshop?.status === "Subscribed" ? [[btn(v.t.ask.forecast, "forecast")]] : []), footer(v.t)],
  };
}

/** Объяснение строится только из фактов, по которым выбран шаг. */
export async function whyScreen(v: View): Promise<Screen> {
  const { t, p, s } = v;
  const { step } = await p.getRecommendations(s);
  const w = t.step.why;
  const facts: string[] = [];
  const a = step.activity;
  const last = a?.attempts.at(-1);

  if (step.kind === "frozen" || step.kind === "freeze-risk") {
    const risk = await p.getFreezeRisk(s);
    if (step.kind === "frozen") facts.push(w.frozen);
    if (!risk.windowRecords.some((r) => r.status === "present" || r.status === "late")) {
      facts.push(w.risk(t.dateShort(risk.windowStart), t.dateShort(risk.windowEnd)));
    }
    if (step.absences?.length) facts.push(w.absences(t.listJoin(step.absences.map((d) => t.dateShort(d)))));
  }
  if (a) {
    if (step.kind === "locked") facts.push(w.locked(a.attempts.length));
    if (step.kind === "rejected" && last) facts.push(w.rejected(t.dateShort(last.date)));
    if (step.kind === "prerequisite") facts.push(w.new);
    if (step.kind === "pending" && last) facts.push(w.pending(t.dateShort(last.date)));
    facts.push(step.workshop && step.prerequisites
      ? w.needed(esc(step.workshop.title), step.prerequisites.done, step.prerequisites.total)
      : w.generic(esc(t.tasks.level(a.skill, a.requiredForLevel!))));
    if (step.workshop?.status === "Ongoing" || step.workshop?.status === "Subscribed") facts.push(w.enrolledAnyway);
    if (last?.feedback && last.status === "Reject") facts.push(w.feedback(esc(last.feedback)));
  }
  if (step.kind === "prepare") {
    const ws = step.workshop!;
    facts.push(w.ready(esc(ws.title), step.prerequisites!.done, step.prerequisites!.total));
    facts.push(w.firstDay(t.dateShort(ws.startDate), t.days(ws.days), t.dateDay(ws.firstSession)));
  }
  if (step.kind === "session" || step.kind === "none") facts.push(w.nothing);

  return {
    text: lines(t.step.whyTitle, "", await stepText(v, step), "", ...facts.map((f) => `• ${f}`), "", t.step.order),
    keyboard: [[stepAction(v, step)], footer(t, "n")],
  };
}
